import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import type { PGlite } from "@electric-sql/pglite";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const local = !!process.env.LOCAL_ADMIN && !url;
const admin = "10000000-0000-4000-8000-000000000001",
  viewer = "10000000-0000-4000-8000-000000000002";
const globalDB = globalThis as typeof globalThis & { labDB?: Promise<PGlite> };
async function lab() {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(".local-data");
  if (
    !(await db.query("select 1 from pg_tables where tablename='devices'")).rows
      .length
  ) {
    await db.exec(
      "begin;create role anon;create role authenticated;create role service_role;" +
        readFileSync("supabase/migrations/001_monitor.sql", "utf8").split(
          "-- Cloud notifications",
        )[0] +
        "insert into members values ('" +
        admin +
        "','admin'),('" +
        viewer +
        "','viewer');commit;",
    );
  }
  return db;
}
const uuid = z.string().uuid(),
  name = z.string().trim().min(1).max(80),
  date = z.iso.datetime({ offset: true });
const conditions = [
  "healthy",
  "imbalance",
  "misalignment",
  "looseness",
  "overheating",
] as const;
const labels = [...conditions, "stage0", "stage1+"] as const;
const num = z.number().finite(),
  count = z.int().nonnegative();
const event = z
  .strictObject({
    v: z.literal(1),
    id: uuid,
    device: uuid,
    motor: name,
    session: uuid,
    seq: count,
    at: date,
    clock: z.enum(["synced", "unknown", "suspect"]),
    flags: z.array(name).max(16),
    temperature: num.nullable(),
    temperatureUnit: z.literal("degC"),
    vibration: z.partialRecord(
      z.enum(["X_RMS", "Y_RMS", "Z_RMS", "X_Peak", "Y_Peak", "Z_Peak"]),
      num.nonnegative(),
    ),
    unit: z
      .enum(["m/s²", "g", "SIMULATED_native_unknown", "KAIST_native_unknown"])
      .nullable(),
    rate: num.positive().nullable(),
    window: num.positive().nullable(),
    schema: name,
    calibration: name.nullable(),
    origin: z.enum(["sensor", "replay"]),
    model: z.enum(["KAIST", "SIMULATED"]).nullable(),
    version: name.nullable(),
    prediction: z.enum(labels).nullable(),
    probabilities: z
      .partialRecord(z.enum(labels), num.min(0).max(1))
      .nullable(),
    ms: num.nonnegative().nullable(),
    provenance: z.enum(["experimental", "simulated"]).nullable(),
    status: z.string().min(1).max(200),
  })
  .refine((e) => {
    if (Object.keys(e.vibration).length && !e.unit) return false;
    if (!e.prediction) return !e.probabilities && e.status !== "ready";
    const sim = e.model === "SIMULATED",
      keys = sim ? conditions : ["stage0", "stage1+"];
    const p: Record<string, number | undefined> | null = e.probabilities;
    return (
      e.model &&
      e.version === "1.0-" + e.model &&
      e.provenance === (sim ? "simulated" : "experimental") &&
      (keys as readonly string[]).includes(e.prediction) &&
      e.status === "ready" &&
      (!p ||
        (Object.keys(p).length === keys.length &&
          Math.abs(keys.reduce((s, k) => s + Number(p[k]), 0) - 1) < 0.001 &&
          p[e.prediction] === Math.max(...(Object.values(p) as number[]))))
    );
  });
const device = z.object({ device: uuid });
const schemas = {
  list: z.object({}),
  register: z.object({ name, motor: name, threshold: num.nullable() }),
  history: device.extend({
    start: date,
    end: date,
    offset: count.max(10000000),
    size: count.min(1).max(4000),
    condition: z.enum(labels).optional(),
    origin: z.enum(["replay", "sensor"]).optional(),
    mode: z.enum(["manual", "automatic"]).optional(),
  }),
  key: device.extend({ issue: z.boolean() }),
  ack: device.extend({ id: uuid }),
  display: device.extend({
    chosen: z.enum(conditions).nullable(),
    note: z.string().max(240).optional(),
  }),
  ingest: device
    .extend({
      motor: name,
      queue: z.object({
        pending: count,
        capacity: count.positive(),
        quarantine: count,
      }),
      events: z.array(event).min(1).max(20),
    })
    .refine((b) =>
      b.events.every((e) => e.device === b.device && e.motor === b.motor),
    ),
};
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
export function GET() {
  return reply({
    mode: local
      ? "lab"
      : url &&
          process.env.SUPABASE_SECRET_KEY &&
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
        ? "cloud"
        : "setup",
  });
}
export async function POST(req: Request) {
  try {
    const op = new URL(req.url).searchParams.get("op") as keyof typeof schemas;
    if (!Object.hasOwn(schemas, op))
      return reply({ error: "Unknown operation" }, 400);
    const token = req.headers
      .get("authorization")
      ?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return reply({ error: "Authentication required" }, 401);
    const reader = req.body?.getReader();
    let raw = "";
    const decoder = new TextDecoder();
    let length = 0;
    if (reader)
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 65536) return reply({ error: "64 KiB maximum" }, 413);
        raw += decoder.decode(value, { stream: true });
      }
    const parsed = schemas[op].safeParse(JSON.parse(raw + decoder.decode()));
    if (!parsed.success)
      return reply(
        {
          error: "Invalid " + op + " " + parsed.error.issues[0].path.join("."),
        },
        op === "ingest" && parsed.error.issues[0].path[0] === "events"
          ? 422
          : 400,
      );
    const args: Record<string, unknown> = parsed.data;
    let actor: string | null = null,
      secret: string | undefined;
    const cloud =
      !local && url
        ? createClient(url, process.env.SUPABASE_SECRET_KEY!, {
            auth: { persistSession: false, autoRefreshToken: false },
          })
        : null;
    if (op === "ingest") args.digest = sha(token);
    else {
      actor = local
        ? token === process.env.LOCAL_ADMIN
          ? admin
          : token === process.env.LOCAL_VIEWER
            ? viewer
            : null
        : ((await cloud?.auth.getUser(token))?.data.user?.id ?? null);
      if (!actor) return reply({ error: "Sign in again" }, 401);
      if (op === "key") {
        secret = args.issue ? randomBytes(32).toString("hex") : undefined;
        args.digest = secret ? sha(secret) : null;
      }
    }
    let data;
    if (local) {
      const db = await (globalDB.labDB ??= lab());
      data = (
        await db.query<{ result: any }>(
          "select monitor($1,$2,$3::jsonb) result",
          [actor, op, JSON.stringify(args)],
        )
      ).rows[0].result;
      if (op === "register" && data.id)
        await db.query("insert into viewers values($1,$2)", [data.id, viewer]);
    } else if (cloud) {
      const res = await cloud.rpc("monitor", { actor, op, args });
      if (res.error) throw Error("Database unavailable");
      data = res.data;
    } else return reply({ error: "Setup required" }, 503);
    if (data.error) return reply(data, data.error === "Slow down" ? 429 : 403);
    return reply({ ...data, secret });
  } catch (err) {
    return err instanceof SyntaxError
      ? reply({ error: "Malformed JSON" }, 400)
      : reply(
          { error: "Service unavailable. Check configuration and migrations." },
          503,
        );
  }
}

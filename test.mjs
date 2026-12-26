import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const A = randomBytes(24).toString("hex"),
  V = randomBytes(24).toString("hex");
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-p", "3547", "-H", "127.0.0.1"],
  {
    stdio: "inherit",
    env: { ...process.env, LOCAL_ADMIN: A, LOCAL_VIEWER: V },
  },
);
const url = "http://127.0.0.1:3547";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(op, args = {}, token = A, status = 200) {
  const res = await fetch(url + "/api?op=" + op, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const data = await res.json();
  assert.equal(
    res.status,
    status,
    op + " " + JSON.stringify(data).slice(0, 100),
  );
  return data;
}
let browser;
try {
  await wait(2200);
  assert.equal((await (await fetch(url + "/api")).json()).mode, "lab");
  const { id: device } = await api("register", {
    name: "Test Pi",
    motor: "M1",
    threshold: 55,
  });
  const { secret } = await api("key", { device, issue: true });
  await api("display", { device, chosen: "healthy" }, V, 403);
  await api("key", { device, issue: true }, V, 403);
  await api("list", {}, secret, 401);
  const params = {
    device,
    start: "2000-01-01T00:00:00Z",
    end: "2099-01-01T00:00:00Z",
    size: 20,
    offset: 0,
  };
  await api("history", { ...params, device: randomUUID() }, V, 403);
  const sample = JSON.parse(fs.readFileSync("app/preview.json"))[0];
  const event = {
    ...sample,
    at: new Date().toISOString(),
    id: randomUUID(),
    v: 1,
    motor: "M1",
    device,
    seq: 1,
    session: randomUUID(),
  };
  const packet = {
    device,
    motor: "M1",
    queue: { pending: 1, capacity: 100, quarantine: 0 },
    events: [event],
  };
  await api("ingest", packet, "invalid", 403);
  await api("ingest", { ...packet, events: [{}] }, secret, 422);
  await api("ingest", packet, secret);
  await wait(150);
  await api("ingest", packet, secret);
  await wait(150);
  await api(
    "ingest",
    {
      ...packet,
      events: [
        {
          ...event,
          at: "2020-01-01T00:00:00Z",
          id: randomUUID(),
          seq: 0,
          origin: "sensor",
          temperature: 99,
        },
      ],
    },
    secret,
  );
  let h = await api("history", params, V);
  assert.equal(h.rows.length, 2);
  assert.equal(h.current.event, event.id);
  assert.equal(h.alerts.length, 0);
  await api("display", { device, chosen: "overheating" });
  h = await api("history", params, V);
  assert.equal(h.chosen, "overheating");
  assert.deepEqual(h.current.payload, event);
  console.log("Access control, duplicate, manual isolation, backfill passed");
  const proc = spawn(process.env.PYTHON || "python", ["pi/check.py"], {
    stdio: "inherit",
    env: {
      ...process.env,
      VS_DEVICE: device,
      VS_MOTOR: "M1",
      VS_URL: url + "/api?op=ingest",
      VS_TOKEN: secret,
    },
  });
  assert.equal(await new Promise((r) => proc.on("exit", r)), 0);
  h = await api("history", params, V);
  assert.equal(h.rows.length, 4);
  assert.equal(h.current.payload.origin, "replay");
  assert.equal(h.current.chosen, "overheating");
  browser = await chromium.launch({
    executablePath: process.env.CHROME,
    headless: true,
  });
  const pages = [];
  for (const token of [A, V]) {
    const p = await browser.newPage();
    p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => console.error(e.message));
    await p.goto(url);
    await p.locator("input[name=password]").fill(token);
    await p.getByText("Sign in", { exact: true }).click();
    await p.locator(".selector select").selectOption(device);
    await p.waitForSelector(".manual");
    await p.waitForSelector(".records tbody tr");
    pages.push(p);
  }
  assert.equal(await pages[1].locator(".output").count(), 0);
  await pages[0].locator(".output").click();
  await pages[0].getByText("Return to automatic").click();
  await pages[1].waitForSelector(".manual", { state: "hidden" });

  for (const seq of [10, 11, 12]) {
    await wait(180);
    await api(
      "ingest",
      {
        ...packet,
        events: [
          {
            ...event,
            id: randomUUID(),
            at: new Date().toISOString(),
            seq,
            origin: "sensor",
            temperature: seq === 12 ? 30 : 75,
          },
        ],
      },
      secret,
    );
    h = await api("history", params, V);
    assert.equal(h.alerts.length, 1);
    if (seq === 10) await api("ack", { device, id: h.alerts[0].id });
    if (seq === 11) assert(h.alerts[0].acknowledged && !h.alerts[0].resolved);
    if (seq === 12) assert(h.alerts[0].resolved);
  }
  console.log(
    "Rule alert deduplication, acknowledgement and resolution passed",
  );
  await api("key", { device, issue: false });
  await api("ingest", packet, secret, 403);
  console.log(
    "Second session, read-only UI, automatic mode and revocation passed",
  );
} finally {
  await browser?.close();
  server.kill();
}

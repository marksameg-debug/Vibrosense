"use client";
import { useEffect, useState, useRef } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  Activity,
  LayoutDashboard,
  History,
  Bell,
  Cpu,
  SlidersHorizontal,
  Pause,
  Play,
  Download,
  LogOut,
  Radio,
  Wifi,
  CheckCircle2,
  AlertTriangle,
  Thermometer,
  AudioLines,
  ChevronRight,
  X,
  CircleHelp,
  MonitorPlay,
  Plus,
  Layers,
} from "lucide-react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Motor from "./Motor";
import preview from "./preview.json";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const cloud =
  url && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ? createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
    : null;
const conditions = [
  "healthy",
  "imbalance",
  "misalignment",
  "looseness",
  "overheating",
];
const tabs = ["Overview", "History", "Alerts", "Devices"];
const icons = [LayoutDashboard, History, Bell, Cpu];
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "Unknown");
const fmt = (n, d = 2) => (n == null ? "—" : Number(n.toFixed(d)));
const time = (s) => (s ? new Date(s).toLocaleTimeString("en-GB") : "—");
const stamp = (s) => (s ? new Date(s).toLocaleString() : "—");
const iso = (n) => new Date(n).toISOString();
const colors = ["#236af2", "#00ab9d", "#9156e8"];
const empty: any = {
  rows: [],
  alerts: [],
};
const demoDevice = {
  id: "offline",
  name: "Demo station",
  motor: "Motor 01",
  manage: true,
};
function Brand() {
  return (
    <div className="brand">
      <i>
        <Activity />
      </i>
      Vibro<span>Sense</span>
    </div>
  );
}
function Chart({
  rows,
  temp,
  metric,
}: {
  rows: any[];
  temp?: boolean;
  metric: string;
}) {
  const [hide, setHide] = useState([]);
  const axes = temp ? ["Temperature"] : ["X", "Y", "Z"];
  const data = [];
  const every = Math.max(1, Math.ceil(rows.length / 240));
  let prev = 0;
  rows
    .slice()
    .reverse()
    .forEach((r, i) => {
      let at = Date.parse(r.acquired);
      if (prev && at - prev > 3500)
        data.push({
          at: prev + 1000,
        });
      prev = at;
      if (i % every === 0 || i === rows.length - 1)
        data.push({
          at,
          Temperature: r.payload.temperature,
          ...Object.fromEntries(
            (temp ? [] : axes).map((a) => [
              a,
              r.payload.vibration[a + "_" + metric],
            ]),
          ),
        });
    });
  return (
    <>
      {!temp && (
        <div className="legend">
          {axes.map((a, i) => (
            <button
              key={a}
              aria-pressed={!hide.includes(a)}
              style={{
                opacity: hide.includes(a) ? 0.4 : 1,
              }}
              onClick={() =>
                setHide(
                  hide.includes(a)
                    ? hide.filter((x) => x !== a)
                    : hide.length < 2
                      ? [...hide, a]
                      : hide,
                )
              }
            >
              <b
                style={{
                  background: colors[i],
                }}
              />
              {a}
              {" axis"}
            </button>
          ))}
        </div>
      )}
      <div className="plot">
        {data.some((r) => axes.some((a) => r[a] != null)) ? (
          <ResponsiveContainer width={"100%"} height={"100%"}>
            <AreaChart
              data={data}
              margin={{
                right: 15,
                top: 10,
                left: -9,
              }}
            >
              <defs>
                {axes.map((a, i) => (
                  <linearGradient
                    key={a}
                    id={"fill" + a}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset={"0%"}
                      stopColor={temp ? "#f58b24" : colors[i]}
                      stopOpacity={".22"}
                    />
                    <stop
                      offset={"100%"}
                      stopColor={temp ? "#f58b24" : colors[i]}
                      stopOpacity="0"
                    />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid
                vertical={false}
                strokeDasharray="4 4"
                stroke={"#dfe6ef"}
              />
              <XAxis
                type="number"
                domain={["dataMin", "dataMax"]}
                dataKey="at"
                tickFormatter={time}
                minTickGap={28}
                tickCount={6}
                axisLine={false}
                tickLine={false}
                tickMargin={10}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                width={53}
                domain={temp ? ["auto", "auto"] : [0, "auto"]}
                tickFormatter={(n) => String(fmt(n, 2))}
              />
              <Tooltip
                labelFormatter={time}
                contentStyle={{
                  borderRadius: 10,
                  fontSize: 12,
                }}
              />
              {axes.map((a, i) => (
                <Area
                  key={a}
                  hide={hide.includes(a)}
                  type="linear"
                  isAnimationActive={false}
                  dataKey={a}
                  stroke={temp ? "#ee8821" : colors[i]}
                  strokeWidth={2}
                  fill={"url(#fill" + a + ")"}
                  dot={rows.length === 1}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="blank">No readings in this range</div>
        )}
      </div>
    </>
  );
}
function download(rows) {
  const flat = rows.map(({ payload, ...r }) => ({
    ...r,
    ...payload,
    ...payload.vibration,
  }));
  const keys = Array.from(new Set<string>(flat.flatMap((r) => Object.keys(r))));
  const cell = (v) => {
    const s = typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
    return (
      '"' +
      (typeof v === "string" && /^[\s=+@-]/.test(s) ? "'" : "") +
      s.replaceAll('"', '""') +
      '"'
    );
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        [
          keys.join(","),
          ...flat.map((r) => keys.map((k) => cell(r[k])).join(",")),
        ].join("\r\n"),
      ],
      {
        type: "text/csv",
      },
    ),
  );
  a.download = "vibrosense.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export default function Home() {
  const [mode, setMode] = useState("loading"),
    [auth, setAuth] = useState(""),
    [error, err] = useState(""),
    [devices, setDevices] = useState([]),
    [admin, setAdmin] = useState(false),
    [id, select] = useState(""),
    [tab, go] = useState(0);
  const [snapshot, set] = useState(empty),
    [busy, loading] = useState(false),
    [tick, refresh] = useState(0),
    [now, clock] = useState(0),
    [paused, pause] = useState(0),
    [span, range] = useState(60),
    [metric, choose] = useState("RMS"),
    [sub, subscribe] = useState("Connecting");
  const [page, turn] = useState(0),
    [filters, filter] = useState<Record<string, string>>({}),
    [anchor, freeze] = useState(0),
    [modal, open] = useState(""),
    [item, inspect] = useState(),
    [manual, pick] = useState(""),
    [secret, key] = useState(""),
    [demo, play] = useState(0),
    [override, overrideWith] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const dev = demo ? demoDevice : devices.find((d) => d.id === id),
    history = tab === 1;
  const end = history
    ? anchor
    : paused ||
      (demo ? Math.min(now, demo + (preview.length - 1) * 1000) : now);
  const start = history
    ? filters.start
      ? Date.parse(filters.start)
      : 0
    : end - span * 1000;
  const params = {
    device: id,
    start: iso(start),
    end: iso(history && filters.end ? Date.parse(filters.end) : end),
    size: history ? 13 : span + 1,
    offset: history ? page * 12 : 0,
    ...(history
      ? {
          condition: filters.condition || undefined,
          origin: filters.origin || undefined,
          mode: filters.mode || undefined,
        }
      : {}),
  };
  async function api(op, body = {}) {
    const token = cloud
      ? (await cloud.auth.getSession()).data.session?.access_token
      : auth;
    const res = await fetch("/api?op=" + op, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const j = await res.json();
    if (!res.ok) throw Error(j.error);
    return j;
  }
  function problem(e) {
    err(e.message || "Disconnected");
  }
  function navigate(i) {
    go(i);
    turn(0);
    freeze(Date.now());
    err("");
  }
  function enter() {
    const t = Date.now();
    clock(t);
    play(t - 59000);
    filter({});
    key("");
    overrideWith(localStorage.getItem("vs-choice") || "");
    navigate(0);
  }
  useEffect(() => {
    clock(Date.now());
    if (location.protocol === "file:") {
      setMode("setup");
      enter();
    } else {
      fetch("/api")
        .then((r) => r.json())
        .then((j) => setMode(j.mode))
        .catch(problem);
      if (cloud)
        cloud.auth
          .getSession()
          .then(({ data }) => setAuth(data.session?.access_token || ""));
    }
    const t = setInterval(() => clock(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    if (!auth || demo) return;
    let active = true;
    api("list")
      .then((j) => {
        if (active) {
          setDevices(j.devices);
          setAdmin(j.admin);
          if (!id && j.devices.length) select(j.devices[0].id);
          else if (!j.devices.length) navigate(3);
        }
      })
      .catch(problem);
    return () => {
      active = false;
    };
  }, [auth, tick, demo, id]);
  useEffect(() => {
    if (!id || demo || !auth) return;
    let active = true,
      pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const j = await api("history", {
          ...params,
          ...(!history && !paused
            ? {
                start: iso(Date.now() - span * 1000),
                end: iso(Date.now() + 3000),
              }
            : {}),
        });
        if (active) {
          set({
            ...j,
            id,
          });
          err("");
        }
      } catch (e) {
        if (active) {
          if ((e as Error).message === "Forbidden") set(empty);
          problem(e);
        }
      } finally {
        pending = false;
        if (active) loading(false);
      }
    }
    loading(true);
    load();
    const timer = setInterval(load, cloud ? 6000 : 1200);
    const channel = cloud
      ?.channel("monitor-" + id)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "signals",
          filter: "device=eq." + id,
        },
        load,
      )
      .subscribe((s) => {
        if (active) subscribe(s === "SUBSCRIBED" ? "Subscribed" : "Polling");
      });
    return () => {
      active = false;
      clearInterval(timer);
      if (channel) cloud?.removeChannel(channel);
    };
  }, [id, auth, tick, filters, page, tab, anchor, paused, span, demo]);
  const data = !demo && snapshot.id === id ? snapshot : empty;
  let rows = data.rows;
  let current = data.current;
  if (demo) {
    const last = Math.min(
      preview.length - 1,
      Math.floor(((history ? anchor : paused || now) - demo) / 1000),
    );
    const changes = JSON.parse(localStorage.getItem("vs-log") || "[]").filter(
      (a: any) => a.at >= demo + 59000,
    );
    rows = preview
      .slice(0, last + 1)
      .map((payload, i) => {
        const acquired = iso(demo + i * 1000),
          chosen = changes.find((a) => a.at <= demo + i * 1000)?.chosen || null;
        return {
          acquired,
          received: null,
          chosen,
          mode: chosen ? "manual" : "automatic",
          payload: {
            ...payload,
            at: acquired,
          },
          event: "preview-" + i,
        };
      })
      .reverse();
    current = rows[0];
    rows = rows
      .filter(
        (r) =>
          r.acquired >= params.start &&
          r.acquired <= params.end &&
          (!history ||
            ((!filters.condition ||
              filters.condition === r.payload.prediction) &&
              (!filters.mode || filters.mode === r.mode) &&
              (!filters.origin || filters.origin === "replay"))),
      )
      .slice(params.offset, params.offset + params.size);
  }
  const e = current?.payload,
    chosen = demo ? override : data.chosen,
    fresh = !!e && (!!demo || now - Date.parse(e.at) < 15000),
    connected = !demo && now - Date.parse(data.seen) < 20000;
  const result =
    chosen ||
    (fresh && conditions.includes(e.prediction) ? e.prediction : null);
  const healthy = result === "healthy",
    queue = data.queue;
  const active = demo || paused ? rows[0]?.payload : e || rows[0]?.payload;
  const plotRows = rows.filter(
    (r) =>
      !r.suspect &&
      r.payload.origin === active?.origin &&
      r.payload.unit === active?.unit,
  );
  const units = active?.unit?.includes("unknown")
    ? "Native units · unverified"
    : active?.unit || "Unit unavailable";
  async function change(ch, note = "") {
    if (demo) {
      const log = JSON.parse(localStorage.getItem("vs-log") || "[]");
      log.unshift({
        actor: "local demo",
        at: Date.now(),
        previous: override,
        chosen: ch,
        note,
      });
      localStorage.setItem("vs-log", JSON.stringify(log));
      localStorage.setItem("vs-choice", ch);
      overrideWith(ch);
    } else {
      await api("display", {
        device: id,
        chosen: ch || null,
        note,
      });
      set({
        ...data,
        chosen: ch,
      });
      refresh((x) => x + 1);
    }
    open("");
  }
  async function login(f) {
    const password = String(f.get("password"));
    if (cloud) {
      const { data, error } = await cloud.auth.signInWithPassword({
        email: String(f.get("email")),
        password,
      });
      if (error) throw error;
      setAuth(data.session.access_token);
    } else {
      const res = await fetch("/api?op=list", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + password,
        },
        body: "{}",
      });
      if (!res.ok) throw Error("Unable to open local session");
      setAuth(password);
    }
    err("");
  }
  if (!demo && !auth)
    return (
      <main className="welcome">
        <section>
          <Brand />
          <Motor />
          <h1>Machine condition monitoring</h1>
          {error && <p role="alert">{error}</p>}
          {mode === "loading" ? (
            "Connecting…"
          ) : mode === "setup" ? (
            <p>
              Cloud setup required. Configure Supabase to connect a device, or
              explore predictions from the supplied simulated dataset.
            </p>
          ) : (
            <form
              onSubmit={(ev) => {
                ev.preventDefault();
                login(new FormData(ev.currentTarget)).catch(problem);
              }}
            >
              {cloud && (
                <input
                  required={true}
                  name="email"
                  type="email"
                  placeholder="Email"
                />
              )}
              <input
                name="password"
                type="password"
                required={true}
                placeholder={
                  cloud ? "Password" : "Local role token from terminal"
                }
              />
              <button className="primary">Sign in</button>
            </form>
          )}
          <button onClick={enter}>
            <MonitorPlay />
            Open offline replay
          </button>
        </section>
      </main>
    );
  const recent = rows.slice(0, history ? 12 : 5);
  const table = (
    <section className="records">
      <div className="row">
        <h2>{history ? "Prediction history" : "Recent readings"}</h2>
        {history ? (
          <button disabled={!recent.length} onClick={() => download(recent)}>
            <Download />
            Export page
          </button>
        ) : (
          <button onClick={() => navigate(1)}>
            {"View history "}
            <ChevronRight />
          </button>
        )}
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Acquired",
                "Temperature",
                "Original prediction",
                "Source",
                "Display at receipt",
                "",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {recent.map((r) => (
              <tr key={r.event}>
                <td>
                  {history ? stamp(r.acquired) : time(r.acquired)}{" "}
                  {r.suspect && "⚠ Clock"}
                </td>
                <td>
                  {fmt(r.payload.temperature)}
                  {" \xb0C"}
                </td>
                <td>{cap(r.payload.prediction)}</td>
                <td>
                  {cap(r.payload.origin)}
                  {" \xb7 "}
                  {r.payload.provenance || "No model"}
                </td>
                <td>
                  {r.chosen ? "Manual demo · " + cap(r.chosen) : "Automatic"}
                </td>
                <td>
                  <button
                    onClick={() => {
                      inspect(r);
                      open("Record details");
                    }}
                  >
                    Details
                    <ChevronRight />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!recent.length && (
        <p>{busy ? "Loading…" : "No readings in this range"}</p>
      )}
      {history && (
        <div className="row">
          <button disabled={!page} onClick={() => turn(page - 1)}>
            Previous
          </button>
          {"Page "}
          {page + 1}
          <button disabled={rows.length <= 12} onClick={() => turn(page + 1)}>
            Next
          </button>
        </div>
      )}
    </section>
  );
  return (
    <>
      <header>
        <div className="bar">
          <Brand />
          <nav>
            {tabs.map((t, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={t}
                  className={tab === i ? "selected" : ""}
                  onClick={() => navigate(i)}
                >
                  <Icon />
                  {t}
                </button>
              );
            })}
          </nav>
          <div className="flex items-center gap-2">
            <span className="badge">
              {demo
                ? "Offline replay"
                : mode === "lab"
                  ? "Local lab"
                  : admin
                    ? "Admin"
                    : "Viewer"}
            </span>
            <button
              title={demo ? "Exit replay" : "Sign out"}
              onClick={() => {
                if (demo) {
                  play(0);
                  pause(0);
                  navigate(0);
                } else {
                  cloud?.auth.signOut();
                  setAuth("");
                  select("");
                  setDevices([]);
                  set(empty);
                  setAdmin(false);
                  navigate(0);
                }
              }}
            >
              <LogOut />
            </button>
          </div>
        </div>
      </header>
      <main>
        <div className="row title">
          <div>
            <h1>{tab === 0 ? "Machine overview" : tabs[tab]}</h1>
            <p>
              {demo
                ? "CSV replay · Simulated motor data · Local demo only"
                : "Machine condition monitoring"}
            </p>
          </div>
          {dev && (
            <label className="selector">
              <Cpu />
              <select
                aria-label="Motor"
                value={dev.id}
                disabled={!!demo}
                onChange={(ev) => {
                  select(ev.target.value);
                  turn(0);
                  pause(0);
                  key("");
                }}
              >
                {(demo ? [dev] : devices).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.motor}
                    {" \xb7 "}
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {error && <div role="alert">{error}</div>}
        {!dev && tab !== 3 && (
          <section>
            {admin
              ? "Register a device to begin."
              : "Waiting for authorized devices…"}
          </section>
        )}
        {dev && tab === 0 && (
          <>
            {demo > 0 && now - demo >= preview.length * 1000 && !paused && (
              <div role="alert">
                End of replay <button onClick={enter}>Restart replay</button>
              </div>
            )}
            <div className="top">
              <section className="hero">
                <Motor />
                <div className="content">
                  <div className="eyebrow">
                    <Radio />
                    {" Motor condition"}
                  </div>
                  <h2 aria-live="polite">
                    {result ? (
                      <>
                        {healthy ? (
                          <CheckCircle2 className="good" />
                        ) : (
                          <AlertTriangle className="warn" />
                        )}
                        {"Motor status: "}
                        {healthy ? "Healthy." : "Faulty."}
                      </>
                    ) : !e ? (
                      busy ? (
                        "Loading…"
                      ) : (
                        "Waiting for data"
                      )
                    ) : !fresh ? (
                      "Stale / Unavailable"
                    ) : e.model === "KAIST" ? (
                      "Unknown"
                    ) : (
                      "Model unavailable"
                    )}
                  </h2>
                  {result && !healthy && (
                    <strong>
                      {"Condition: "}
                      {cap(result)}.
                    </strong>
                  )}
                  <div className="tags">
                    {chosen && <span className="manual">Manual demo</span>}
                    {e && (
                      <span>
                        {e.origin === "replay" ? "Replay" : "Sensor data"}
                      </span>
                    )}
                    {e?.provenance && (
                      <span>
                        {cap(e.provenance)}
                        {" model"}
                      </span>
                    )}
                  </div>
                  <div className="original">
                    {"Original prediction \xb7 "}
                    <b>{cap(e?.prediction)}</b>{" "}
                    {e?.probabilities &&
                      " · " +
                        fmt(e.probabilities[e.prediction] * 100, 1) +
                        "% probability"}
                  </div>
                  {e?.status && e.status !== "ready" && (
                    <small>{e.status}</small>
                  )}
                </div>
              </section>
              <section className="sync">
                <h2>
                  <Wifi />
                  Connection status
                </h2>
                {[
                  [
                    "Device",
                    demo
                      ? "Not connected"
                      : connected
                        ? "Connected"
                        : "Offline",
                  ],
                  [
                    "Data freshness",
                    demo
                      ? "Replay only"
                      : fresh
                        ? "Fresh"
                        : e
                          ? "Stale"
                          : "Waiting",
                  ],
                  [
                    "Cloud subscription",
                    demo ? "Off" : cloud ? sub : "Local polling",
                  ],
                  [
                    "Upload queue",
                    queue
                      ? queue.pending +
                        " / " +
                        queue.capacity +
                        " · " +
                        queue.quarantine +
                        " quarantined"
                      : "Unavailable",
                  ],
                  [
                    "Synchronization",
                    demo
                      ? "Local playback"
                      : !connected
                        ? "Disconnected"
                        : queue?.quarantine
                          ? "Check queue"
                          : queue?.pending > 1
                            ? "Catching up"
                            : "Uploading",
                  ],
                ].map(([a, b]) => (
                  <div key={a} className="row">
                    {a}
                    <b>{b}</b>
                  </div>
                ))}
              </section>
            </div>
            <div className="row controls">
              <h2>
                <Activity />
                Signal trends
              </h2>
              <div className="flex gap-2">
                <select
                  aria-label="Time range"
                  value={span}
                  onChange={(ev) => range(+ev.target.value)}
                >
                  {[30, 60, 300, 900, 3600].map((n) => (
                    <option key={n} value={n}>
                      {n < 60 ? n + " sec" : n / 60 + " min"}
                    </option>
                  ))}
                </select>
                <button onClick={() => pause(paused ? 0 : Date.now())}>
                  {paused ? <Play /> : <Pause />}
                  {paused ? "Resume" : "Pause view"}
                </button>
              </div>
            </div>
            <div className="plots">
              <section>
                <h2>
                  <Thermometer className="orange" />
                  Motor temperature
                </h2>
                <div className="number">
                  {fmt(active?.temperature, 1)} <small>°C</small>
                </div>
                <p>
                  {"Temperature \xb7 "}
                  {active?.origin || "no source"}
                </p>
                <Chart rows={plotRows} metric={metric} temp={true} />
              </section>
              <section>
                <div className="row">
                  <h2>
                    <AudioLines />
                    Vibration
                  </h2>
                  <div className="switch">
                    {["RMS", "Peak"].map((m) => (
                      <button
                        key={m}
                        className={m === metric ? "on" : ""}
                        onClick={() => choose(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="values">
                  {["X", "Y", "Z"].map((a, i) => (
                    <b key={a}>
                      <small
                        style={{
                          color: colors[i],
                        }}
                      >
                        {a}
                      </small>{" "}
                      {fmt(active?.vibration[a + "_" + metric])}
                    </b>
                  ))}
                </div>
                <p>
                  {metric}
                  {" \xb7 "}
                  {units}
                </p>
                <Chart rows={plotRows} metric={metric} />
              </section>
            </div>
            <section>
              <h2>
                <Layers />
                Original prediction timeline
              </h2>
              <div className="timeline">
                {plotRows
                  .slice()
                  .reverse()
                  .map((r) => (
                    <i
                      key={r.event}
                      title={
                        time(r.acquired) + " · " + cap(r.payload.prediction)
                      }
                      style={{
                        left:
                          Math.max(
                            0,
                            (100 * (Date.parse(r.acquired) - start)) /
                              span /
                              1000,
                          ) + "%",
                        width: 100 / span + "%",
                        background:
                          [
                            "#13ad89",
                            "#ed9725",
                            "#8b5cf6",
                            "#2376ed",
                            "#ea5363",
                          ][conditions.indexOf(r.payload.prediction)] ||
                          "#94a3b8",
                      }}
                    />
                  ))}
              </div>
              <div className="row wrap">
                {Array.from(
                  new Set<string>(plotRows.map((r) => r.payload.prediction)),
                ).map((c) => (
                  <span key={c || "unknown"}>
                    <b
                      style={{
                        color:
                          [
                            "#13ad89",
                            "#ed9725",
                            "#8b5cf6",
                            "#2376ed",
                            "#ea5363",
                          ][conditions.indexOf(c)] || "#94a3b8",
                      }}
                    >
                      ●{" "}
                    </b>
                    {cap(c)}
                  </span>
                ))}
                <span>
                  {plotRows.length}
                  {" windows \xb7 "}
                  {active?.origin || "waiting"}
                </span>
              </div>
            </section>
            <section className="row wrap">
              {[
                ["Acquired", stamp(e?.at)],
                ["Cloud receipt", demo ? "—" : stamp(current?.received)],
                ["Inference", fmt(e?.ms) + " ms"],
                ["Clock quality", e?.clock || "—"],
              ].map(([a, b]) => (
                <div key={a}>
                  <p>{a}</p>
                  <b>{b}</b>
                </div>
              ))}
            </section>
            {table}
          </>
        )}
        {dev && history && (
          <>
            <section className="row wrap">
              {Object.entries({
                condition: [...conditions, "stage0", "stage1+"],
                origin: ["sensor", "replay"],
                mode: ["automatic", "manual"],
              }).map(([k, list]) => (
                <label key={k}>
                  {cap(k)}{" "}
                  <select
                    value={filters[k] || ""}
                    onChange={(ev) => {
                      filter({
                        ...filters,
                        [k]: ev.target.value,
                      });
                      turn(0);
                    }}
                  >
                    <option value={""}>All</option>
                    {list.map((v) => (
                      <option key={v} value={v}>
                        {cap(v)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {["start", "end"].map((k) => (
                <label key={k}>
                  {cap(k)}{" "}
                  <input
                    type="datetime-local"
                    value={filters[k] || ""}
                    onChange={(ev) => {
                      filter({
                        ...filters,
                        [k]: ev.target.value,
                      });
                      turn(0);
                    }}
                  />
                </label>
              ))}
              <button
                onClick={() => {
                  filter({});
                  navigate(1);
                }}
              >
                Reset
              </button>
            </section>
            {table}
          </>
        )}
        {tab === 2 && (
          <section>
            <h2>
              <Bell />
              Device alerts
            </h2>
            {demo || !data.alerts.length ? (
              <p>
                No alerts. Replay and manual selections do not create live
                alerts.
              </p>
            ) : (
              data.alerts.map((a) => (
                <div key={a.id} className="row wrap alert">
                  <b>{a.kind}</b>
                  {stamp(a.opened)}
                  {" \xb7 "}
                  {a.resolved ? "Resolved" : "Open"}
                  {a.acknowledged ? (
                    "Acknowledged"
                  ) : dev?.manage ? (
                    <button
                      onClick={() =>
                        api("ack", {
                          device: id,
                          id: a.id,
                        })
                          .then(() => refresh(tick + 1))
                          .catch(problem)
                      }
                    >
                      Acknowledge
                    </button>
                  ) : (
                    "Unacknowledged"
                  )}
                </div>
              ))
            )}
          </section>
        )}
        {tab === 3 && (
          <>
            {dev && (
              <section>
                <h2>
                  <Cpu />
                  {dev.name}
                  {" \xb7 "}
                  {dev.motor}
                </h2>
                <p>
                  {"Last seen \xb7 "}
                  {stamp(data.seen)}
                  {" \xb7 Temperature rule "}
                  {dev.threshold == null ? "off" : dev.threshold + " °C"}
                </p>
                {!demo && (
                  <>
                    <p>
                      {"Device ID \xb7 "}
                      {id}
                    </p>
                    {dev.manage && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            if (
                              !dev.issued ||
                              confirm("Replace the existing upload key?")
                            )
                              api("key", {
                                device: id,
                                issue: true,
                              })
                                .then((j) => {
                                  key(j.secret);
                                  refresh(tick + 1);
                                })
                                .catch(problem);
                          }}
                        >
                          Issue key
                        </button>
                        <button
                          disabled={!dev.issued}
                          onClick={() => {
                            if (confirm("Revoke this upload key?"))
                              api("key", {
                                device: id,
                                issue: false,
                              })
                                .then(() => {
                                  key("");
                                  refresh(tick + 1);
                                })
                                .catch(problem);
                          }}
                        >
                          Revoke
                        </button>
                      </div>
                    )}
                    <p>
                      Set VS_URL to this site’s /api?op=ingest endpoint. Set
                      VS_DEVICE, VS_MOTOR and VS_TOKEN on the Pi, then run the
                      sender.
                    </p>
                    {secret && (
                      <code>
                        {"Save once \xb7 "}
                        {secret} <button onClick={() => key("")}>Hide</button>
                      </code>
                    )}
                  </>
                )}
              </section>
            )}
            {!demo && admin && (
              <section>
                <h2>
                  <Plus />
                  Register device
                </h2>
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const f = new FormData(ev.currentTarget);
                    api("register", {
                      name: f.get("name"),
                      motor: f.get("motor"),
                      threshold: f.get("threshold")
                        ? Number(f.get("threshold"))
                        : null,
                    })
                      .then((j) => {
                        select(j.id);
                        key("");
                        refresh(tick + 1);
                      })
                      .catch(problem);
                  }}
                >
                  <input
                    name="name"
                    required={true}
                    placeholder="Device name"
                  />
                  <input required={true} name="motor" placeholder="Motor ID" />
                  <input
                    type="number"
                    step="any"
                    name="threshold"
                    placeholder={"Optional alert \xb0C"}
                  />
                  <button className="primary">Register</button>
                </form>
              </section>
            )}
            <section>
              <h2>
                <CircleHelp />
                About VibroSense
              </h2>
              <p>
                A Raspberry Pi 4 processes MPU6050 vibration and Temperature via
                an MCP3008 ADC. The Pi queues readings offline and uploads over
                HTTPS. The five-condition model uses simulated training data.
                KAIST stages are experimental and do not diagnose faults.
              </p>
            </section>
          </>
        )}
      </main>
      {dev?.manage && (
        <button
          className="output"
          title="Output controls"
          aria-label="Output controls"
          onClick={() => {
            pick(chosen || "");
            open("Output controls");
          }}
        >
          <SlidersHorizontal />
        </button>
      )}
      <dialog ref={dialog} onCancel={() => open("")}>
        <div className="row">
          <h2>{modal}</h2>
          <button aria-label="Close" onClick={() => open("")}>
            <X />
          </button>
        </div>
        {modal === "Record details" ? (
          <pre>{JSON.stringify(item, null, 2)}</pre>
        ) : (
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              change(
                manual,
                String(new FormData(ev.currentTarget).get("note")),
              ).catch(problem);
            }}
          >
            <p>
              {dev?.motor}
              {" \xb7 Display only"}
            </p>
            <select
              aria-label="Output mode"
              value={manual ? "manual" : "auto"}
              onChange={(ev) =>
                pick(ev.target.value === "auto" ? "" : "healthy")
              }
            >
              <option value="auto">Automatic AI output</option>
              <option value="manual">Manual/demo output</option>
            </select>
            {manual && (
              <select
                aria-label="Condition"
                value={manual}
                onChange={(ev) => pick(ev.target.value)}
              >
                {conditions.map((c) => (
                  <option key={c} value={c}>
                    {cap(c)}
                  </option>
                ))}
              </select>
            )}
            <input name="note" maxLength={240} placeholder="Optional note" />
            <button className="primary">Apply</button>
            <button type="button" onClick={() => change("").catch(problem)}>
              Return to automatic
            </button>
            {error && <p>{error}</p>}
          </form>
        )}
      </dialog>
    </>
  );
}

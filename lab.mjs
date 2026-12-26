import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
if (process.env.NEXT_PUBLIC_SUPABASE_URL)
  throw Error("Use a separate local folder without cloud configuration");
for (const name of ["LOCAL_ADMIN", "LOCAL_VIEWER"]) {
  process.env[name] = randomBytes(24).toString("hex");
  console.log(name, process.env[name]);
}
spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1"],
  { stdio: "inherit" },
);

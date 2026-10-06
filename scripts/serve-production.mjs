import { spawn } from "node:child_process";
import { isAbsolute } from "node:path";
import { inspectDatabase } from "./check-backup.mjs";

if (Number(process.versions.node.split(".")[0]) < 24)
  throw new Error("Node 24+ is required.");
if (!process.env.PUMP_LEDGER_DB || !isAbsolute(process.env.PUMP_LEDGER_DB))
  throw new Error(
    "PUMP_LEDGER_DB must be an explicit absolute production database path.",
  );
const url = new URL(process.env.PUMP_PUBLIC_URL ?? "");
if (
  url.protocol !== "https:" ||
  !url.hostname.includes(".") ||
  url.pathname !== "/" ||
  url.username ||
  url.password ||
  url.search ||
  url.hash ||
  (url.port && url.port !== "443")
)
  throw new Error("PUMP_PUBLIC_URL must be an HTTPS domain origin.");
if (process.env.PUMP_REGISTRATION_ENABLED !== "0")
  throw new Error("The station pilot requires PUMP_REGISTRATION_ENABLED=0.");
if (!inspectDatabase(process.env.PUMP_LEDGER_DB).owners)
  throw new Error("Provision the first owner before starting production.");
process.umask(0o077);
const port = process.env.PORT ?? "3000";
if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)
  throw new Error("Invalid production port.");
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    port,
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
      PUMP_BUILD_DIR: process.env.PUMP_BUILD_DIR ?? ".next",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
child.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 1));

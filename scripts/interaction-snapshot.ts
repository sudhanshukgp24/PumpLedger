import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Review a consistent copy so activity on localhost cannot invalidate the fingerprint.
if (!process.env.PUMP_SAMPLE_PASSWORD)
  throw new Error("Set PUMP_SAMPLE_PASSWORD for the sample owner.");
const temp = mkdtempSync(join(tmpdir(), "pump-review-snapshot-"));
const env = {
  ...process.env,
  PUMP_LEDGER_DB: join(temp, "snapshot.sqlite"),
  PUMP_BUILD_DIR: ".next-build",
  PUMP_SAMPLE_URL: "http://127.0.0.1:3105",
  PUMP_REVIEW_SNAPSHOT: "1",
};
let server: ReturnType<typeof spawn> | undefined;
try {
  execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/backup.ts", env.PUMP_LEDGER_DB],
    { env: process.env, stdio: "pipe" },
  );
  server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      "3105",
    ],
    { env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let logs = "";
  server.stdout?.on("data", (chunk) => (logs += chunk));
  server.stderr?.on("data", (chunk) => (logs += chunk));
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null) throw new Error(logs);
    try {
      if ((await fetch(env.PUMP_SAMPLE_URL + "/api/health")).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const review = spawn(
    process.execPath,
    ["--import", "tsx", "scripts/interaction-smoke.ts"],
    { env, stdio: "inherit" },
  );
  const code = await new Promise<number | null>((resolve, reject) => {
    review.once("error", reject);
    review.once("exit", resolve);
  });
  if (code !== 0)
    throw new Error(`Snapshot interaction review failed (${code}).`);
  console.log(
    "Snapshot review passed. The operational database was not used for UI mutations.",
  );
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => server!.once("exit", resolve));
  }
  rmSync(temp, { recursive: true, force: true });
}

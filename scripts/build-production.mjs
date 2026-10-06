import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
const temporary = mkdtempSync(join(tmpdir(), "pump-production-build-"));
try {
  const env = {
    ...process.env,
    NODE_ENV: "production",
    PUMP_LEDGER_DB: join(temporary, "build.sqlite"),
    PUMP_BUILD_DIR: process.env.PUMP_BUILD_DIR ?? ".next",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  // Initialize schema once before Next starts parallel page-data workers.
  execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      "const { db } = await import('./src/lib/store.ts'); db.close();",
    ],
    { env, stdio: "inherit" },
  );
  execFileSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
    stdio: "inherit",
    env,
  });
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

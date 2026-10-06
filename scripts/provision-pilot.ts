import {
  readFileSync,
  writeFileSync,
  closeSync,
  openSync,
  unlinkSync,
} from "node:fs";
import { isAbsolute } from "node:path";
import { publicOrigin } from "../src/lib/production";

const args = process.argv.slice(2);
const option = (key: string) => args[args.indexOf(key) + 1];
const origin = publicOrigin();
if (
  !origin ||
  !process.env.PUMP_LEDGER_DB ||
  !isAbsolute(process.env.PUMP_LEDGER_DB)
)
  throw new Error("Set PUMP_PUBLIC_URL and an absolute PUMP_LEDGER_DB path.");
const output = args.includes("--activation-file")
  ? option("--activation-file")
  : undefined;
if (!output || !isAbsolute(output))
  throw new Error(
    "Supply --activation-file with a new absolute private file path.",
  );
if (!args.includes("--config") && !args.includes("--recover-owner"))
  throw new Error("Supply --config PILOT.json or --recover-owner OWNER_EMAIL.");
process.umask(0o077);
// Reserve a private output file before creating an account. Never print the activation token.
closeSync(openSync(output, "wx", 0o600));
try {
  const { provisionPilot, ownerActivation } = await import("../src/lib/pilot");
  const activation = args.includes("--recover-owner")
    ? ownerActivation(option("--recover-owner"))
    : provisionPilot(JSON.parse(readFileSync(option("--config"), "utf8")));
  writeFileSync(
    output,
    JSON.stringify(
      {
        url: `${origin}/activate?token=${activation.token}`,
        expires: activation.expires,
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
  console.log(
    `Owner activation saved to a private file: ${output}. It expires in 24 hours.`,
  );
} catch (error) {
  unlinkSync(output);
  throw error;
}

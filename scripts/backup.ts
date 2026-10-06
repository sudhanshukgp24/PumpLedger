import { mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { db } from "../src/lib/store";
import { inspectDatabase } from "./check-backup.mjs";
process.umask(0o077);
const destination = resolve(
  process.argv[2] ??
    `data/backups/pump-ledger-${new Date().toISOString().replaceAll(":", "-")}.sqlite`,
);
mkdirSync(dirname(destination), { recursive: true });
db.exec(`VACUUM INTO '${destination.replaceAll("'", "''")}'`);
db.close();
inspectDatabase(destination);
console.log(`Consistent SQLite backup saved: ${destination}`);

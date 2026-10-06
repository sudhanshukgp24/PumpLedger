import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { inspectDatabase } from "./check-backup.mjs";
export function invalidateRestoredSessions(file) {
  if (!inspectDatabase(file).owners)
    throw new Error("The backup has no active owner.");
  const database = new DatabaseSync(file);
  try {
    database.exec(
      "BEGIN IMMEDIATE; DELETE FROM sessions; UPDATE access_links SET used_at=datetime('now') WHERE used_at IS NULL; COMMIT;",
    );
    database.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } finally {
    database.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  if (!process.argv[2])
    throw new Error("Supply the offline restored database path.");
  invalidateRestoredSessions(resolve(process.argv[2]));
  console.log(
    "Restored sessions and outstanding activation links invalidated.",
  );
}

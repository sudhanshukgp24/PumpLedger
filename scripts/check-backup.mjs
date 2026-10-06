import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function inspectDatabase(file) {
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    const check = database.prepare("PRAGMA quick_check").all();
    if (check.length !== 1 || Object.values(check[0])[0] !== "ok")
      throw new Error("SQLite integrity check failed.");
    if (database.prepare("PRAGMA foreign_key_check").all().length)
      throw new Error("Database foreign-key check failed.");
    const tables = database
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((row) => row.name);
    for (const table of [
      "tenants",
      "users",
      "sessions",
      "requests",
      "audit",
      "media",
      "access_links",
      "attempts",
    ])
      if (!tables.includes(table))
        throw new Error(`Missing database table: ${table}`);
    const tenants = database.prepare("SELECT state FROM tenants").all();
    for (const tenant of tenants) {
      const state = JSON.parse(tenant.state);
      if (
        !state ||
        typeof state !== "object" ||
        Array.isArray(state) ||
        !["products", "tanks", "nozzles", "shifts"].every((key) =>
          Array.isArray(state[key]),
        ) ||
        (state.outlets === undefined
          ? typeof state.outlet !== "string"
          : !Array.isArray(state.outlets)) ||
        (state.readings !== undefined && !Array.isArray(state.readings))
      )
        throw new Error("Invalid station state in backup.");
    }
    return {
      tenants: tenants.length,
      owners: Number(
        database
          .prepare(
            "SELECT count(*) n FROM users WHERE role='owner' AND active=1",
          )
          .get().n,
      ),
      media: Number(database.prepare("SELECT count(*) n FROM media").get().n),
    };
  } finally {
    database.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  if (!process.argv[2])
    throw new Error("Usage: node scripts/check-backup.mjs BACKUP.sqlite");
  const result = inspectDatabase(resolve(process.argv[2]));
  if (process.argv.includes("--require-owner") && result.owners < 1)
    throw new Error("Backup has no active owner.");
  console.log(
    JSON.stringify({
      passed: true,
      ...result,
    }),
  );
}

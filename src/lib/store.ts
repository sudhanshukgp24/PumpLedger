import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { auditChanges } from "./audit-changes";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import {
  emptyState,
  normalize,
  scopeState,
  type Actor,
  type State,
} from "./domain";
const file = process.env.PUMP_LEDGER_DB ?? resolve("data/pump-ledger.sqlite");
mkdirSync(dirname(file), { recursive: true });
export const db = new DatabaseSync(file);
db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS tenants(id TEXT PRIMARY KEY,state TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,tenant TEXT NOT NULL REFERENCES tenants(id),name TEXT NOT NULL,role TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,tenant TEXT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,at TEXT NOT NULL,detail TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS requests(id TEXT NOT NULL,actor TEXT NOT NULL,tenant TEXT NOT NULL,PRIMARY KEY(id,actor,tenant));
CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,tenant TEXT NOT NULL,outlet TEXT NOT NULL,operator TEXT NOT NULL,mime TEXT NOT NULL,bytes BLOB NOT NULL,at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS access_links(token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL,created_by TEXT NOT NULL,used_at TEXT);
CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY,count INTEGER NOT NULL,reset INTEGER NOT NULL);`);
function column(table: string, name: string, definition: string) {
  if (
    !(
      db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
    ).some((c) => c.name === name)
  )
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
}
column("users", "active", "INTEGER NOT NULL DEFAULT 1");
column("users", "outlets", `TEXT NOT NULL DEFAULT '["main"]'`);
column("users", "customer_id", "TEXT NOT NULL DEFAULT ''");
column("requests", "fingerprint", "TEXT NOT NULL DEFAULT ''");
export function hashPassword(p: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(p, salt, 64).toString("hex")}`;
}
export function checkPassword(p: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const actual = scryptSync(p, salt, 64),
    expected = Buffer.from(hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export function readState(tenant: string, outlet?: string): State {
  const r = db.prepare("SELECT state FROM tenants WHERE id=?").get(tenant) as
    { state: string } | undefined;
  if (!r) throw new Error("Organization not found.");
  const s = normalize(JSON.parse(r.state));
  return outlet ? scopeState(s, outlet) : s;
}
export function actorRow(row: Record<string, unknown>): Actor {
  return {
    id: String(row.id),
    tenant: String(row.tenant),
    name: String(row.name),
    role: row.role as Actor["role"],
    outlets: JSON.parse(String(row.outlets ?? '["main"]')),
    customerId: String(row.customer_id ?? ""),
    active: row.active !== 0,
  };
}
export function users(tenant: string, includeInactive = false): Actor[] {
  return db
    .prepare(
      `SELECT id,tenant,name,role,outlets,customer_id,active FROM users WHERE tenant=? ${includeInactive ? "" : "AND active=1"} ORDER BY name`,
    )
    .all(tenant)
    .map(actorRow);
}
export function assertActor(actor: Actor) {
  const row = db
    .prepare("SELECT * FROM users WHERE id=? AND tenant=? AND active=1")
    .get(actor.id, actor.tenant);
  if (!row || row.role !== actor.role)
    throw new Error("Session no longer authorized. Sign in again.");
  const trusted = actorRow(row);
  if ((actor.customerId ?? "") !== trusted.customerId)
    throw new Error("Session customer identity is not authorized.");
  const outlet = actor.outlet ?? "main";
  if (outlet === "all" && trusted.role !== "owner")
    throw new Error("Organization-wide access requires owner permission.");
  if (trusted.role !== "owner" && !(trusted.outlets ?? []).includes(outlet))
    throw new Error("Outlet access denied.");
  return trusted;
}
export function mutate(
  actor: Actor,
  action: string,
  change: (s: State) => void,
  requestId?: string,
  fingerprint = "",
  capturedAt?: string,
  metadata?: Record<string, unknown>,
) {
  db.exec("BEGIN IMMEDIATE");
  try {
    assertActor(actor);
    if (requestId) {
      const prior = db
        .prepare(
          "SELECT fingerprint FROM requests WHERE id=? AND actor=? AND tenant=?",
        )
        .get(requestId, actor.id, actor.tenant);
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          throw new Error(
            "Submission changed after it was saved. Refresh and try again.",
          );
        db.exec("COMMIT");
        return;
      }
    }
    const s = readState(actor.tenant);
    const before = JSON.stringify(s);
    change(s);
    const after = JSON.stringify(s);
    db.prepare("UPDATE tenants SET state=? WHERE id=?").run(
      after,
      actor.tenant,
    );
    db.prepare(
      "INSERT INTO audit(tenant,actor,action,at,detail) VALUES(?,?,?,?,?)",
    ).run(
      actor.tenant,
      actor.id,
      action,
      new Date().toISOString(),
      JSON.stringify({
        by: actor.name,
        outlet: actor.outlet ?? "main",
        capturedAt,
        metadata,
        format: 2,
        beforeHash: createHash("sha256").update(before).digest("hex"),
        afterHash: createHash("sha256").update(after).digest("hex"),
        changes: auditChanges(JSON.parse(before), JSON.parse(after)),
      }),
    );
    if (requestId)
      db.prepare(
        "INSERT INTO requests(id,actor,tenant,fingerprint) VALUES(?,?,?,?)",
      ).run(requestId, actor.id, actor.tenant, fingerprint);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export const fingerprint = (action: string, input: Record<string, unknown>) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        action,
        Object.entries(input)
          .filter(
            ([k]) =>
              !["request", "back"].includes(k) && !k.startsWith("$ACTION"),
          )
          .sort(([a], [b]) => a.localeCompare(b)),
      ]),
    )
    .digest("hex");
export function audit(tenant: string) {
  return db
    .prepare(
      "SELECT audit.*,users.name FROM audit LEFT JOIN users ON users.id=audit.actor WHERE audit.tenant=? ORDER BY audit.id DESC LIMIT 50",
    )
    .all(tenant) as {
    id: number;
    name: string;
    action: string;
    at: string;
    detail: string;
  }[];
}
export function createTenant(id: string, state: State = emptyState()) {
  db.prepare("INSERT INTO tenants(id,state) VALUES(?,?)").run(
    id,
    JSON.stringify(normalize(state)),
  );
}

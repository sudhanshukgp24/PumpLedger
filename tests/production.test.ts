import { test, after } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
const temporary = mkdtempSync(join(tmpdir(), "pumpledger-production-test-"));
process.env.PUMP_LEDGER_DB = join(temporary, "pilot.sqlite");
const { auditChanges } = await import("../src/lib/audit-changes");
const { db, readState, users, checkPassword } =
  await import("../src/lib/store");
const { provisionPilot, ownerActivation } = await import("../src/lib/pilot");
const { acceptAccessLink } = await import("../src/lib/onboarding");
const { registrationEnabled, publicOrigin } =
  await import("../src/lib/production");
const { inspectDatabase } = await import("../scripts/check-backup.mjs");
const { invalidateRestoredSessions } =
  await import("../scripts/invalidate-restored-sessions.mjs");
const { execute } = await import("../src/lib/service");
const { meterReference } = await import("../src/lib/station-readings");

function apply(
  original: unknown,
  changes: ReturnType<typeof auditChanges>,
  reverse = false,
) {
  let result = structuredClone(original);
  for (const change of reverse ? [...changes].reverse() : changes) {
    const op = reverse
      ? change.op === "add"
        ? "remove"
        : change.op === "remove"
          ? "add"
          : "replace"
      : change.op;
    const value = reverse ? change.before : change.after;
    if (!change.path.length) {
      result = structuredClone(value);
      continue;
    }
    let parent = result as Record<string | number, unknown>;
    for (const key of change.path.slice(0, -1))
      parent = parent[key] as typeof parent;
    const key = change.path.at(-1)!;
    if (Array.isArray(parent) && op === "remove") parent.splice(Number(key), 1);
    else if (Array.isArray(parent) && op === "add")
      parent.splice(Number(key), 0, structuredClone(value));
    else if (op === "remove") delete parent[key];
    else parent[key] = structuredClone(value);
  }
  return result;
}
test("audit changes reconstruct additions, edits, deletions, reordered collections and zero values in both directions", () => {
  const fixtures = [
    [
      { rows: [{ id: "a", amount: 0, history: [] }], total: 0 },
      {
        rows: [
          { id: "a", amount: 100, history: [{ reason: "correction" }] },
          { id: "b", amount: 5 },
        ],
        total: 105,
      },
    ],
    [
      { rows: [{ id: "a" }, { id: "b" }], flag: false },
      { rows: [{ id: "b" }, { id: "a" }], note: "ok" },
    ],
    [{ rows: [1, 2, 3] }, { rows: [1] }],
    [null, { readings: [] }],
  ];
  for (const [before, after] of fixtures) {
    const changes = auditChanges(before, after);
    assert.deepEqual(apply(before, changes), after);
    assert.deepEqual(apply(after, changes, true), before);
  }
});
let pilot: ReturnType<typeof provisionPilot>;
test("first-pump provisioning creates one empty workspace and a hashed, single-use owner activation", () => {
  pilot = provisionPilot({
    ownerName: "Pilot owner",
    ownerEmail: "pilot@example.test",
    organization: "Pilot fuels",
    stationName: "Pilot station",
  });
  const state = readState(pilot.tenant);
  assert.equal(state.outlets.length, 1);
  assert.equal(state.outlets[0].name, "Pilot station");
  assert.equal(state.readings.length, 0);
  assert.equal(state.products.length, 0);
  const link = db.prepare("SELECT token FROM access_links").get()!;
  assert.notEqual(link.token, pilot.token);
  assert.equal(
    link.token,
    createHash("sha256").update(pilot.token).digest("hex"),
  );
  assert.throws(() => provisionPilot({}), /empty database/);
  acceptAccessLink(pilot.token, "Pilot-password-1234", "Pilot-password-1234");
  assert.ok(
    checkPassword(
      "Pilot-password-1234",
      String(
        db.prepare("SELECT password FROM users WHERE id=?").get(pilot.user)!
          .password,
      ),
    ),
  );
  assert.throws(
    () =>
      acceptAccessLink(
        pilot.token,
        "Pilot-password-1234",
        "Pilot-password-1234",
      ),
    /invalid or expired/,
  );
});
test("administrative owner recovery revokes current sessions and previous links without changing station data", () => {
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    "test-session",
    pilot.user,
    Date.now() + 60000,
  );
  const state = JSON.stringify(readState(pilot.tenant));
  const first = ownerActivation("pilot@example.test"),
    second = ownerActivation("pilot@example.test");
  assert.equal(db.prepare("SELECT count(*) n FROM sessions").get()!.n, 0);
  assert.throws(
    () =>
      acceptAccessLink(
        first.token,
        "Another-password-123",
        "Another-password-123",
      ),
    /invalid or expired/,
  );
  acceptAccessLink(
    second.token,
    "Another-password-123",
    "Another-password-123",
  );
  assert.equal(JSON.stringify(readState(pilot.tenant)), state);
  assert.throws(() => ownerActivation("unknown@example.test"), /not found/);
});
test("repeated real readings retain reconstructable compact audits instead of complete organization snapshots", () => {
  const owner = { ...users(pilot.tenant)[0], outlet: "main" };
  execute(owner, "product", { name: "Petrol", price: "100", unit: "L" });
  execute(owner, "tank", {
    name: "Petrol tank",
    product: readState(pilot.tenant).products[0].id,
    capacity: "10000",
    opening: "5000",
  });
  execute(owner, "nozzle", {
    name: "Petrol 1",
    tank: readState(pilot.tenant).tanks[0].id,
    meter: "1000",
  });
  const nozzle = readState(pilot.tenant).nozzles[0].id;
  for (let i = 1; i <= 100; i++) {
    const before = readState(pilot.tenant);
    execute(owner, "station-reading", {
      nozzle,
      baseline: meterReference(before, nozzle).key,
      closing: String(1000 + i),
      cash: "100",
      reference: `PILOT-${i}`,
    });
    const entry = JSON.parse(
      String(
        db.prepare("SELECT detail FROM audit ORDER BY id DESC LIMIT 1").get()!
          .detail,
      ),
    );
    const after = readState(pilot.tenant);
    assert.equal(entry.format, 2);
    assert.equal(entry.before, undefined);
    assert.equal(entry.after, undefined);
    assert.deepEqual(apply(before, entry.changes), after);
    assert.deepEqual(apply(after, entry.changes, true), before);
    assert.equal(
      entry.afterHash,
      createHash("sha256").update(JSON.stringify(after)).digest("hex"),
    );
  }
  const auditSize = Number(
    db.prepare("SELECT sum(length(detail)) n FROM audit").get()!.n,
  );
  assert.ok(
    auditSize < JSON.stringify(readState(pilot.tenant)).length * 10,
    "Audit storage must not grow as full-state copies per reading.",
  );
});
test("backup verification accepts older workspace state without migrating it and rejects malformed operational collections", () => {
  const file = join(temporary, "legacy-backup.sqlite");
  db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
  const copy = new DatabaseSync(file);
  try {
    const legacy = JSON.stringify({
      outlet: "Legacy station",
      products: [],
      tanks: [],
      nozzles: [],
      shifts: [],
    });
    copy.prepare("INSERT INTO tenants VALUES(?,?)").run("legacy", legacy);
    assert.equal(inspectDatabase(file).tenants, 2);
    assert.equal(
      copy.prepare("SELECT state FROM tenants WHERE id='legacy'").get()!.state,
      legacy,
    );
    copy.prepare("UPDATE tenants SET state=? WHERE id='legacy'").run(
      JSON.stringify({
        outlet: "Broken",
        products: [],
        tanks: [],
        nozzles: [],
        shifts: [],
        readings: "invalid",
      }),
    );
    assert.throws(() => inspectDatabase(file), /Invalid station state/);
  } finally {
    copy.close();
  }
});
test("verified backups preserve media and station records; restore invalidates sessions and unused password links", () => {
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    "restore-session",
    pilot.user,
    Date.now() + 60000,
  );
  ownerActivation("pilot@example.test");
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    "restore-session-two",
    pilot.user,
    Date.now() + 60000,
  );
  db.prepare("INSERT INTO media VALUES(?,?,?,?,?,?,?)").run(
    "evidence",
    pilot.tenant,
    "main",
    pilot.user,
    "image/png",
    Buffer.from("test-evidence"),
    new Date().toISOString(),
  );
  const backup = join(temporary, "backup.sqlite");
  db.exec(`VACUUM INTO '${backup.replaceAll("'", "''")}'`);
  assert.deepEqual(inspectDatabase(backup), {
    tenants: 1,
    owners: 1,
    media: 1,
  });
  invalidateRestoredSessions(backup);
  const restored = new DatabaseSync(backup, { readOnly: true });
  assert.equal(restored.prepare("SELECT count(*) n FROM sessions").get()!.n, 0);
  assert.equal(
    restored
      .prepare("SELECT count(*) n FROM access_links WHERE used_at IS NULL")
      .get()!.n,
    0,
  );
  assert.equal(
    restored.prepare("SELECT state FROM tenants").get()!.state,
    db.prepare("SELECT state FROM tenants").get()!.state,
  );
  assert.deepEqual(
    restored.prepare("SELECT bytes FROM media").get()!.bytes,
    db.prepare("SELECT bytes FROM media").get()!.bytes,
  );
  restored.close();
  const corrupt = join(temporary, "corrupt.sqlite");
  writeFileSync(corrupt, "not a database");
  assert.throws(() => inspectDatabase(corrupt));
});
test("pilot CLI reserves a private activation file and never prints the activation token", () => {
  const config = join(temporary, "configuration.json"),
    output = join(temporary, "activation.json");
  writeFileSync(
    config,
    JSON.stringify({
      ownerName: "CLI owner",
      ownerEmail: "cli@example.test",
      organization: "CLI fuels",
      stationName: "CLI pump",
    }),
  );
  const stdout = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/provision-pilot.ts",
      "--config",
      config,
      "--activation-file",
      output,
    ],
    {
      env: {
        ...process.env,
        PUMP_PUBLIC_URL: "https://pump.example.test",
        PUMP_LEDGER_DB: join(temporary, "cli.sqlite"),
      },
      encoding: "utf8",
    },
  );
  const activation = JSON.parse(readFileSync(output, "utf8"));
  assert.match(
    activation.url,
    /^https:\/\/pump.example.test\/activate\?token=[a-f0-9]{64}$/,
  );
  assert.ok(!stdout.includes("token="));
  assert.equal(statSync(output).mode & 0o777, 0o600);
  assert.throws(() =>
    execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/provision-pilot.ts",
        "--config",
        config,
        "--activation-file",
        output,
      ],
      {
        env: {
          ...process.env,
          PUMP_PUBLIC_URL: "https://pump.example.test",
          PUMP_LEDGER_DB: join(temporary, "cli.sqlite"),
        },
        stdio: "pipe",
      },
    ),
  );
});
test("production configuration closes registration by default and rejects unsafe public origins", () => {
  const originalMode = process.env.NODE_ENV,
    originalGate = process.env.PUMP_REGISTRATION_ENABLED;
  try {
    Object.assign(process.env, { NODE_ENV: "production" });
    delete process.env.PUMP_REGISTRATION_ENABLED;
    assert.equal(registrationEnabled(), false);
    process.env.PUMP_REGISTRATION_ENABLED = "1";
    assert.equal(registrationEnabled(), true);
    assert.equal(
      publicOrigin("https://pump.example.test/"),
      "https://pump.example.test",
    );
    for (const value of [
      "http://pump.example.test",
      "https://user:password@pump.example.test",
      "https://pump.example.test/path",
      "https://pump.example.test?token=bad",
      "https://pump.example.test:3002",
    ])
      assert.throws(() => publicOrigin(value));
  } finally {
    if (originalMode === undefined)
      Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.assign(process.env, { NODE_ENV: originalMode });
    if (originalGate === undefined)
      delete process.env.PUMP_REGISTRATION_ENABLED;
    else process.env.PUMP_REGISTRATION_ENABLED = originalGate;
  }
});
after(() => {
  db.close();
  rmSync(temporary, { recursive: true, force: true });
});

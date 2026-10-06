import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { generateSampleData, validateSampleData } from "../src/lib/sample-data";
import {
  accountBalance,
  bookStock,
  scopeState,
  money,
  localDate,
} from "../src/lib/domain";
import { paginate } from "../src/lib/pagination";
import { accountingIndex, eligible, voucherXML } from "../src/lib/accounting";
const temp = mkdtempSync(join(tmpdir(), "pump-sample-"));
process.env.PUMP_LEDGER_DB = join(temp, "test.sqlite");
const { db, createTenant, readState } = await import("../src/lib/store");
const { execute } = await import("../src/lib/service");
const { meterReference } = await import("../src/lib/station-readings");
after(() => {
  db.close();
  rmSync(temp, { recursive: true, force: true });
});

test("three-year sample covers every nozzle/day, keeps units separate and all pumps accessible", () => {
  const { state: s, team, manifest } = generateSampleData("2026-10-06");
  assert.equal(manifest.from, "2023-10-06");
  assert.equal(manifest.to, "2026-10-05");
  assert.equal(manifest.days, 1096);
  assert.equal(s.readings.length, 28496);
  assert.deepEqual(
    s.outlets.map((o) => s.nozzles.filter((n) => n.outlet === o.id).length),
    [8, 8, 10],
  );
  assert.equal(s.tanks.length, 6);
  assert.equal(s.products.filter((p) => p.unit === "kg").length, 1);
  assert.equal(s.employeeShifts.length, 9864);
  assert.equal(s.shifts.length, 0);
  assert.equal(
    s.readings.reduce((n, r) => n + r.sale, 0),
    manifest.totals.cashPaise +
      manifest.totals.digitalPaise +
      manifest.totals.creditPaise,
  );
  for (const o of s.outlets) {
    const scoped = scopeState(s, o.id);
    assert.equal(
      scoped.readings.length,
      s.nozzles.filter((n) => n.outlet === o.id).length * manifest.days,
    );
    assert.equal(scoped.outlet, o.name);
  }
  for (const t of s.tanks)
    assert.ok(
      bookStock(s, t.id) >= t.reserve! && bookStock(s, t.id) <= t.capacity,
    );
  for (const c of s.customers) assert.ok(accountBalance(s, c).available >= 0);
  assert.ok(
    s.settlements.every(
      (x) =>
        x.at >
        s.readings.find((r) =>
          r.collections.some((c) => c.id === x.collectionIds[0]),
        )!.at,
    ),
  );
  const latest = s.readings.at(-1)!;
  latest.cash += 1;
  assert.throws(() => validateSampleData(s, team, manifest), /payment balance/);
});

test("sample generation handles leap-day anniversary and is deterministic", () => {
  const a = generateSampleData("2028-02-29"),
    b = generateSampleData("2028-02-29");
  assert.equal(a.manifest.from, "2025-02-28");
  assert.deepEqual(a.manifest, b.manifest);
  assert.deepEqual(a.state.readings[300], b.state.readings[300]);
});

test("full sample accepts a real next reading and correction without duplicating history", () => {
  const { state, team } = generateSampleData(localDate());
  createTenant("sample-three-pumps", state);
  const owner = { ...team[0], outlet: state.outlets[0].id };
  db.prepare(
    "INSERT INTO users(id,tenant,name,role,email,password,outlets) VALUES(?,?,?,?,?,?,?)",
  ).run(
    owner.id,
    owner.tenant,
    owner.name,
    owner.role,
    owner.email,
    "not-a-login",
    JSON.stringify(owner.outlets),
  );
  const nozzle = state.nozzles[0],
    priorStock = bookStock(state, nozzle.tank);
  const sale = money(state.products[0].price * 10);
  execute(owner, "station-reading", {
    nozzle: nozzle.id,
    baseline: meterReference(state, nozzle.id).key,
    closing: String(nozzle.meter + 10),
    cash: String(sale / 100),
    digital: "0",
    credit: "0",
    reference: "SAMPLE-QA-NEXT",
  });
  let saved = readState(owner.tenant),
    latest = saved.readings.at(-1)!;
  assert.equal(saved.readings.length, state.readings.length + 1);
  assert.equal(bookStock(saved, nozzle.tank), priorStock - 10);
  const priorRevision = latest.revision;
  execute(owner, "station-reading-correct", {
    reading: latest.id,
    revision: String(latest.revision),
    baseline: meterReference(saved, nozzle.id).key,
    closing: String(latest.closing),
    cash: String(latest.sale / 100),
    digital: "0",
    credit: "0",
    reference: latest.reference,
    reason: "Sample data integration verification",
  });
  saved = readState(owner.tenant);
  latest = saved.readings.at(-1)!;
  assert.equal(saved.readings.length, state.readings.length + 1);
  assert.equal(latest.revision, priorRevision + 1);
  assert.equal(latest.history.length, 1);
  const index = accountingIndex(saved);
  assert.ok(saved.accounting.every((j) => eligible(saved, j, index)));
  for (const job of saved.accounting) {
    const total = [
      ...voucherXML(saved, job, index).matchAll(
        /<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g,
      ),
    ].reduce((n, m) => n + Math.round(Number(m[1]) * 100), 0);
    assert.equal(total, 0);
  }
});

test("history pagination bounds invalid pages and retains complete last-page records", () => {
  const rows = Array.from({ length: 1096 }, (_, i) => i);
  assert.deepEqual(paginate(rows, "22").rows, rows.slice(1050));
  assert.equal(paginate(rows, "99999").page, 22);
  assert.equal(paginate(rows, "-1").page, 1);
  assert.equal(paginate(rows, "NaN").page, 1);
  assert.equal(paginate(rows, "1.2").page, 1);
  assert.deepEqual(paginate([], "2").rows, []);
});

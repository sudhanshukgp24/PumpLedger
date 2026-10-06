import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
const temp = mkdtempSync(join(tmpdir(), "pump-readings-"));
process.env.PUMP_LEDGER_DB = join(temp, "test.sqlite");
const { db, createTenant, readState } = await import("../src/lib/store");
const { execute } = await import("../src/lib/service");
const { meterReference } = await import("../src/lib/station-readings");
const { bookStock, accountBalance, normalize } =
  await import("../src/lib/domain");
const { stationTime } = await import("../src/lib/employee-shifts");
const { eligible, voucherXML } = await import("../src/lib/accounting");
function fixture() {
  const tenant = randomUUID();
  createTenant(tenant);
  const actor = (role: "owner" | "supervisor" | "operator") => ({
    id: randomUUID(),
    tenant,
    role,
    name: role,
    outlet: "main",
  });
  const owner = actor("owner"),
    manager = actor("supervisor"),
    operator = actor("operator");
  for (const a of [owner, manager, operator])
    db.prepare(
      "INSERT INTO users(id,tenant,name,role,email,password) VALUES(?,?,?,?,?,?)",
    ).run(a.id, tenant, a.name, a.role, a.id + "@local.test", "not-a-login");
  execute(owner, "product", { name: "Petrol", price: "100", unit: "L" });
  let s = readState(tenant);
  const product = s.products[0].id;
  execute(owner, "tank", {
    name: "Tank",
    product,
    capacity: "20000",
    opening: "10000",
  });
  s = readState(tenant);
  const tank = s.tanks[0].id;
  execute(owner, "nozzle", { name: "Nozzle", tank, meter: "1000" });
  s = readState(tenant);
  const nozzle = s.nozzles[0].id;
  execute(owner, "customer", {
    name: "Fleet account",
    model: "postpaid",
    limit: "10000",
  });
  return {
    tenant,
    owner,
    manager,
    operator,
    product,
    tank,
    nozzle,
    customer: readState(tenant).customers[0].id,
  };
}
function input(
  f: ReturnType<typeof fixture>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    nozzle: f.nozzle,
    baseline: meterReference(readState(f.tenant), f.nozzle).key,
    closing: "1010",
    cash: "500",
    digital: "300",
    credit: "200",
    customer: f.customer,
    reference: randomUUID(),
    ...extra,
  };
}
test("manager reading posts sales, stock, split payments and eligible accounting without an employee shift", () => {
  const f = fixture();
  const i = input(f, { request: randomUUID() });
  execute(f.manager, "station-reading", i);
  execute(f.manager, "station-reading", i);
  const s = readState(f.tenant),
    r = s.readings[0];
  assert.equal(s.readings.length, 1);
  assert.equal(s.employeeShifts.length, 0);
  assert.equal(s.shifts.length, 0);
  assert.equal(r.sale, 100000);
  assert.equal(r.quantity, 10);
  assert.equal(bookStock(s, f.tank), 9990);
  assert.equal(r.collections.length, 3);
  assert.equal(accountBalance(s, s.customers[0]).debt, 20000);
  assert.equal(
    s.accounting.reduce((sum, j) => sum + j.amount, 0),
    r.sale,
  );
  assert.ok(s.accounting.every((j) => eligible(s, j)));
  for (const j of s.accounting)
    assert.equal(
      [...voucherXML(s, j).matchAll(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g)].reduce(
        (sum, m) => sum + Math.round(Number(m[1]) * 100),
        0,
      ),
      0,
    );
});
test("insufficient credit and negative stock roll back the complete reading transaction", () => {
  const f = fixture();
  const before = readState(f.tenant);
  assert.throws(
    () =>
      execute(
        f.manager,
        "station-reading",
        input(f, { closing: "1110", cash: "0", digital: "0", credit: "11000" }),
      ),
    /Insufficient/,
  );
  assert.throws(
    () =>
      execute(
        f.manager,
        "station-reading",
        input(f, {
          closing: "11001",
          cash: "1000100",
          digital: "0",
          credit: "0",
        }),
      ),
    /exceeds book stock/,
  );
  assert.deepEqual(readState(f.tenant), before);
});
test("stale meter references, backdated intervals and cross-station/operator writes are rejected", () => {
  const f = fixture();
  const i = input(f, { at: new Date(Date.now() - 2000).toISOString() });
  execute(f.manager, "station-reading", i);
  assert.throws(
    () => execute(f.manager, "station-reading", { ...i, reference: "other" }),
    /reference changed/,
  );
  assert.throws(
    () =>
      execute(
        f.manager,
        "station-reading",
        input(f, { closing: "1020", at: i.at }),
      ),
    /must follow/,
  );
  assert.throws(
    () => execute(f.operator, "station-reading", input(f)),
    /access required/,
  );
  execute(f.owner, "add-outlet", { name: "Other" });
  const other = readState(f.tenant).outlets[1].id;
  assert.throws(
    () => execute({ ...f.owner, outlet: other }, "station-reading", input(f)),
    /not found/,
  );
  execute(f.manager, "station-reading", input(f, { closing: "1020" }));
  assert.equal(readState(f.tenant).readings[1].opening, 1010);
});
test("owner correction preserves snapshots, reverses original posting and only changes latest meter interval", () => {
  const f = fixture();
  execute(f.manager, "station-reading", input(f));
  let s = readState(f.tenant),
    r = s.readings[0];
  const corrected = {
    reading: r.id,
    revision: 0,
    closing: "1012",
    cash: "600",
    digital: "300",
    credit: "300",
    customer: f.customer,
    reference: r.reference,
    reason: "Verified photo",
  };
  assert.throws(
    () => execute(f.manager, "station-reading-correct", corrected),
    /owner access/,
  );
  execute(f.owner, "station-reading-correct", corrected);
  s = readState(f.tenant);
  r = s.readings[0];
  assert.equal(r.history.length, 1);
  assert.equal(JSON.parse(r.history[0].snapshot).closing, 1010);
  assert.equal(r.revision, 1);
  assert.equal(bookStock(s, f.tank), 9988);
  assert.equal(s.nozzles[0].meter, 1012);
  assert.equal(accountBalance(s, s.customers[0]).debt, 30000);
  assert.equal(
    s.accounting.reduce((sum, j) => sum + j.amount, 0),
    120000,
  );
  assert.throws(
    () => execute(f.owner, "station-reading-correct", corrected),
    /changed/,
  );
  execute(f.manager, "station-reading", input(f, { closing: "1022" }));
  assert.throws(
    () =>
      execute(f.owner, "station-reading-correct", {
        ...corrected,
        revision: 1,
      }),
    /later reading/,
  );
});
test("digital reading receipts support bank matching and matched readings cannot be corrected", () => {
  const f = fixture();
  execute(f.manager, "station-reading", input(f));
  let s = readState(f.tenant);
  const r = s.readings[0];
  execute(f.owner, "settlement", {
    reference: "BANK",
    gross: "300",
    fee: "3",
    refund: "0",
    net: "297",
  });
  s = readState(f.tenant);
  const settlement = s.settlements[0].id;
  execute(f.owner, "match-settlement", {
    settlement,
    collections: r.collections.find((c) => c.channel === "digital")!.id,
  });
  assert.throws(
    () =>
      execute(f.owner, "station-reading-correct", {
        reading: r.id,
        revision: 0,
        reason: "Fix",
      }),
    /matched settlement/,
  );
  execute(f.owner, "unmatch-settlement", { settlement, reason: "Review" });
  execute(f.owner, "station-reading-correct", {
    ...input(f),
    reading: r.id,
    revision: 0,
    reason: "Fix",
  });
  assert.equal(readState(f.tenant).readings[0].revision, 1);
});
test("employee schedules support assignments, overlap checks and lifecycle without producing financial transactions", () => {
  const f = fixture();
  const startsAt = new Date(Date.now() - 3600000).toISOString(),
    endsAt = new Date(Date.now() + 3600000).toISOString();
  execute(f.manager, "employee-shift-create", {
    name: "Morning",
    employees: [f.operator.id, f.manager.id],
    startsAt,
    endsAt,
  });
  let s = readState(f.tenant);
  const sh = s.employeeShifts[0];
  assert.equal(sh.employees.length, 2);
  assert.equal(s.accounting.length, 0);
  assert.equal(s.readings.length, 0);
  assert.throws(
    () =>
      execute(f.owner, "employee-shift-create", {
        name: "Overlap",
        employees: [f.operator.id],
        startsAt,
        endsAt,
      }),
    /overlapping/,
  );
  assert.throws(
    () =>
      execute(f.operator, "employee-shift-complete", {
        employeeShift: sh.id,
        revision: 0,
        reason: "Done",
      }),
    /access required/,
  );
  execute(f.manager, "employee-shift-update", {
    employeeShift: sh.id,
    revision: 0,
    name: "Updated",
    employees: [f.operator.id],
    startsAt,
    endsAt,
    reason: "Coverage",
  });
  assert.throws(
    () =>
      execute(f.manager, "employee-shift-complete", {
        employeeShift: sh.id,
        revision: 0,
        reason: "Done",
      }),
    /changed/,
  );
  execute(f.manager, "employee-shift-complete", {
    employeeShift: sh.id,
    revision: 1,
    reason: "Done",
  });
  s = readState(f.tenant);
  assert.equal(s.employeeShifts[0].status, "completed");
  assert.equal(s.employeeShifts[0].history.length, 2);
  assert.equal(s.accounting.length, 0);
  execute(f.manager, "station-reading", input(f));
  assert.equal(readState(f.tenant).readings.length, 1);
});
test("fleet fueling no longer needs a sales shift and meter posting does not double-bill fleet credit", () => {
  const f = fixture();
  execute(f.owner, "customer-settings", {
    customer: f.customer,
    limit: "10000",
    threshold: "0",
    dueDays: "30",
    mode: "percent",
    value: "10",
    active: "yes",
  });
  execute(f.owner, "vehicle", {
    customer: f.customer,
    registration: "MH12TEST",
  });
  execute(f.owner, "driver", { customer: f.customer, name: "Driver" });
  let s = readState(f.tenant);
  execute(f.owner, "credential", {
    customer: f.customer,
    vehicle: s.vehicles[0].id,
    driver: s.drivers[0].id,
  });
  s = readState(f.tenant);
  execute(f.operator, "reserve", {
    nozzle: f.nozzle,
    product: f.product,
    token: s.credentials[0].token,
    amount: "900",
  });
  s = readState(f.tenant);
  assert.throws(
    () => execute(f.manager, "station-reading", input(f)),
    /pending fleet/,
  );
  execute(f.operator, "commit", {
    reservation: s.reservations[0].id,
    quantity: "5",
  });
  assert.throws(
    () => execute(f.owner, "price", { product: f.product, price: "110" }),
    /fleet fueling/,
  );
  execute(
    f.manager,
    "station-reading",
    input(f, { cash: "500", digital: "0", credit: "0" }),
  );
  s = readState(f.tenant);
  assert.equal(s.readings[0].sale, 95000);
  assert.equal(s.readings[0].fleetCredit, 45000);
  assert.equal(s.readings[0].fleetDiscount, 5000);
  assert.equal(accountBalance(s, s.customers[0]).debt, 45000);
  assert.equal(
    s.accounting.reduce((sum, j) => sum + j.amount, 0),
    95000,
  );
});
test("IST local timestamps and additive legacy normalization preserve old records", () => {
  assert.equal(stationTime("2026-10-05T09:00"), "2026-10-05T03:30:00.000Z");
  const s = normalize({ schemaVersion: 2, name: "Old", shifts: [] });
  assert.deepEqual(s.readings, []);
  assert.deepEqual(s.employeeShifts, []);
  assert.equal(s.name, "Old");
});
test("two rapid automatic-time readings remain sequential when the server clock has not advanced", () => {
  const f = fixture();
  const realClock = Date.now;
  const clock = realClock();
  Date.now = () => clock;
  try {
    execute(f.manager, "station-reading", input(f));
    execute(f.manager, "station-reading", input(f, { closing: "1020" }));
    const s = readState(f.tenant);
    assert.equal(s.readings[1].opening, s.readings[0].closing);
    assert.ok(Date.parse(s.readings[1].at) > Date.parse(s.readings[0].at));
    assert.equal(
      s.readings.reduce((sum, r) => sum + r.sale, 0),
      200000,
    );
  } finally {
    Date.now = realClock;
  }
});
test("CNG units, testing returns and reset evidence retain distinct sale and stock outflow", () => {
  const f = fixture();
  execute(f.owner, "product", { name: "CNG", price: "80", unit: "kg" });
  const cng = readState(f.tenant).products.at(-1)!;
  execute(f.owner, "nozzle", {
    name: "CNG meter",
    product: cng.id,
    meter: "100",
  });
  let s = readState(f.tenant);
  const nozzle = s.nozzles.at(-1)!.id;
  execute(f.manager, "station-reading", {
    nozzle,
    baseline: meterReference(s, nozzle).key,
    closing: "110",
    cash: "800",
    digital: "0",
    credit: "0",
    reference: "CNG-1",
  });
  s = readState(f.tenant);
  assert.equal(s.readings[0].unit, "kg");
  assert.equal(bookStock(s, f.tank), 10000);
  execute(
    f.manager,
    "station-reading",
    input(f, {
      closing: "5",
      resetBefore: "1010",
      resetAfter: "0",
      testing: "2",
      returned: "1",
      ownUse: "1",
      sampling: "1",
      cash: "1100",
      digital: "0",
      credit: "0",
      reason: "Meter replaced",
    }),
  );
  s = readState(f.tenant);
  assert.equal(s.readings[1].quantity, 11);
  assert.equal(s.readings[1].outflow, 14);
  assert.equal(bookStock(s, f.tank), 9986);
  assert.throws(
    () => execute(f.manager, "station-reading", input(f, { closing: "4" })),
    /Closing/,
  );
});
test("backdated reading uses observation price and IST accounting date rather than posting date", () => {
  const f = fixture();
  const s = readState(f.tenant);
  s.products[0].price = 110;
  s.products[0].prices = [
    { price: 100, at: "2026-10-01T00:00:00.000Z" },
    { price: 110, at: new Date().toISOString() },
  ];
  db.prepare("UPDATE tenants SET state=? WHERE id=?").run(
    JSON.stringify(s),
    f.tenant,
  );
  execute(
    f.manager,
    "station-reading",
    input(f, { at: "2026-10-04T23:00:00.000Z" }),
  );
  const posted = readState(f.tenant);
  assert.equal(posted.readings[0].price, 100);
  assert.equal(posted.readings[0].businessDate, "2026-10-05");
  assert.ok(
    posted.accounting.every((j) =>
      voucherXML(posted, j).includes("<DATE>20261005</DATE>"),
    ),
  );
});
function batchFixture() {
  const f = fixture();
  execute(f.owner, "nozzle", { name: "Nozzle 2", tank: f.tank, meter: "2000" });
  const second = readState(f.tenant).nozzles.at(-1)!;
  const rows = [
    input(f),
    {
      ...input(f),
      nozzle: second.id,
      baseline: meterReference(readState(f.tenant), second.id).key,
      closing: "2010",
    },
  ];
  return { ...f, second: second.id, rows };
}
test("multi-nozzle submission posts one atomic, idempotent batch at a shared minute-only IST observation", () => {
  const f = batchFixture();
  const request = randomUUID();
  const at = new Date(Date.now() - 120000 + 330 * 60000)
    .toISOString()
    .slice(0, 16);
  const payload = { readings: f.rows, at, request };
  execute(f.manager, "station-readings", payload);
  execute(f.manager, "station-readings", payload);
  const s = readState(f.tenant);
  assert.equal(s.readings.length, 2);
  assert.ok(s.readings.every((r) => r.at === stationTime(at)));
  assert.equal(
    s.readings.reduce((sum, r) => sum + r.sale, 0),
    200000,
  );
  assert.equal(bookStock(s, f.tank), 9980);
  assert.equal(accountBalance(s, s.customers[0]).debt, 40000);
  assert.equal(
    s.accounting.reduce((sum, row) => sum + row.amount, 0),
    200000,
  );
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM audit WHERE tenant=? AND action='station-readings'",
      )
      .get(f.tenant)?.n,
    1,
  );
  assert.throws(
    () =>
      execute(f.manager, "station-readings", {
        ...payload,
        at: "2026-01-01T10:00",
      }),
    /Submission changed/,
  );
});
test("invalid later row rolls back earlier nozzle, customer ledger, media and request identity", () => {
  const f = batchFixture();
  const before = readState(f.tenant);
  const rows = f.rows.map((r, i) => ({
    ...r,
    ...(i ? { closing: "1999" } : { evidence: "iVBORw0KGgo=" }),
  }));
  const request = randomUUID();
  assert.throws(
    () => execute(f.manager, "station-readings", { readings: rows, request }),
    /Nozzle 2:.*Closing must follow/,
  );
  assert.deepEqual(readState(f.tenant), before);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM media WHERE tenant=?").get(f.tenant)
      ?.n,
    0,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM requests WHERE id=?").get(request)?.n,
    0,
  );
  execute(f.manager, "station-readings", { readings: f.rows, request });
  assert.equal(readState(f.tenant).readings.length, 2);
});
test("batch checks cumulative shared-tank stock and customer credit across rows", () => {
  const f = batchFixture();
  const before = readState(f.tenant);
  const stockRows = f.rows.map((r, i) => ({
    ...r,
    closing: String((i ? 2000 : 1000) + 6000),
    cash: "600000",
    digital: "0",
    credit: "0",
  }));
  assert.throws(
    () => execute(f.manager, "station-readings", { readings: stockRows }),
    /Nozzle 2:.*exceeds book stock/,
  );
  const creditRows = f.rows.map((r, i) => ({
    ...r,
    closing: String((i ? 2000 : 1000) + 60),
    cash: "0",
    digital: "0",
    credit: "6000",
  }));
  assert.throws(
    () => execute(f.manager, "station-readings", { readings: creditRows }),
    /Nozzle 2:.*Insufficient/,
  );
  assert.deepEqual(readState(f.tenant), before);
});
test("batch rejects duplicate nozzles, stale baselines, cross-station access and unauthorized roles", () => {
  const f = batchFixture();
  const before = readState(f.tenant);
  assert.throws(
    () =>
      execute(f.manager, "station-readings", {
        readings: [f.rows[0], f.rows[0]],
      }),
    /each nozzle once/,
  );
  assert.throws(
    () =>
      execute(f.manager, "station-readings", {
        readings: [f.rows[0], { ...f.rows[1], baseline: "stale" }],
      }),
    /Nozzle 2:.*reference changed/,
  );
  assert.throws(
    () => execute(f.operator, "station-readings", { readings: f.rows }),
    /access required/,
  );
  assert.throws(
    () => execute(f.manager, "station-readings", { readings: [] }),
    /Select at least/,
  );
  assert.throws(
    () => execute(f.manager, "station-readings", { readings: [null] }),
    /Invalid reading row/,
  );
  assert.deepEqual(readState(f.tenant), before);
  execute(f.owner, "add-outlet", { name: "Other" });
  const o = readState(f.tenant).outlets[1].id;
  execute({ ...f.owner, outlet: o }, "product", {
    name: "Other petrol",
    price: "100",
    unit: "kg",
  });
  const p = readState(f.tenant).products.at(-1)!.id;
  execute({ ...f.owner, outlet: o }, "nozzle", {
    name: "Other nozzle",
    product: p,
    meter: "10",
  });
  const n = readState(f.tenant).nozzles.at(-1)!;
  assert.throws(
    () =>
      execute(f.manager, "station-readings", {
        readings: [f.rows[0], { ...f.rows[1], nozzle: n.id }],
      }),
    /not found/,
  );
  assert.equal(readState(f.tenant).readings.length, 0);
});
test("automatic-time batch shares one timestamp after every selected nozzle baseline", () => {
  const f = batchFixture();
  const realClock = Date.now;
  const clock = realClock();
  Date.now = () => clock;
  try {
    execute(f.manager, "station-readings", { readings: f.rows });
    const before = readState(f.tenant);
    const next = f.rows.map((r) => ({
      ...r,
      reference: randomUUID(),
      baseline: meterReference(before, String(r.nozzle)).key,
      closing: String(Number(r.closing) + 10),
    }));
    execute(f.manager, "station-readings", { readings: next });
    const s = readState(f.tenant);
    assert.equal(s.readings[0].at, s.readings[1].at);
    assert.equal(s.readings[2].at, s.readings[3].at);
    assert.ok(Date.parse(s.readings[2].at) > Date.parse(s.readings[0].at));
  } finally {
    Date.now = realClock;
  }
});
test("four payment channels preserve digital settlement compatibility and correction snapshots", () => {
  const f = fixture();
  execute(
    f.manager,
    "station-reading",
    input(f, { digital: "0", upi: "200", card: "100" }),
  );
  let s = readState(f.tenant),
    r = s.readings[0];
  assert.equal(r.upi, 20000);
  assert.equal(r.card, 10000);
  assert.equal(r.digital, 30000);
  assert.equal(r.collections.filter((c) => c.channel === "digital").length, 2);
  assert.equal(r.collections.find((c) => c.method === "upi")?.amount, 20000);
  assert.equal(r.collections.find((c) => c.method === "card")?.amount, 10000);
  execute(f.owner, "station-reading-correct", {
    ...input(f),
    reading: r.id,
    revision: 0,
    closing: "1012",
    cash: "500",
    digital: "0",
    upi: "300",
    card: "100",
    credit: "300",
    reference: r.reference,
    reason: "Verified channels",
  });
  r = readState(f.tenant).readings[0];
  assert.equal(r.digital, 40000);
  assert.equal(r.upi, 30000);
  assert.equal(r.card, 10000);
  assert.equal(JSON.parse(r.history[0].snapshot).upi, 20000);
});
test("combined four-channel payments conserve row and channel totals, including rounding and retries", () => {
  const f = batchFixture();
  const payload = {
    paymentScope: "combined",
    readings: [f.rows[0], { ...f.rows[1], closing: "2010.003" }],
    cash: "600.01",
    upi: "700.02",
    card: "500",
    credit: "200.27",
    customer: f.customer,
    request: randomUUID(),
  };
  execute(f.manager, "station-readings", payload);
  execute(f.manager, "station-readings", payload);
  const s = readState(f.tenant);
  assert.equal(s.readings.length, 2);
  for (const [channel, expected] of [
    ["cash", 60001],
    ["upi", 70002],
    ["card", 50000],
    ["credit", 20027],
  ] as const)
    assert.equal(
      s.readings.reduce((sum, r) => sum + (r[channel] ?? 0), 0),
      expected,
    );
  assert.ok(
    s.readings.every(
      (r) =>
        r.cash + r.digital + r.credit === r.sale &&
        r.digital === r.upi! + r.card!,
    ),
  );
  assert.ok(
    s.readings.every(
      (r) =>
        r.batch === s.readings[0].batch &&
        r.paymentAllocation === "proportional",
    ),
  );
  assert.equal(accountBalance(s, s.customers[0]).debt, 20027);
  assert.equal(
    s.accounting.reduce((sum, job) => sum + job.amount, 0),
    200030,
  );
  const original = s.readings[0];
  execute(f.owner, "station-reading-correct", {
    reading: original.id,
    revision: 0,
    closing: String(original.closing),
    cash: (original.sale / 100).toFixed(2),
    upi: "0",
    card: "0",
    credit: "0",
    reference: original.reference,
    reason: "Verified payment correction",
  });
  const corrected = readState(f.tenant).readings[0];
  assert.equal(corrected.batch, original.batch);
  assert.equal(corrected.paymentAllocation, undefined);
  assert.equal(
    JSON.parse(corrected.history[0].snapshot).paymentAllocation,
    "proportional",
  );
  assert.equal(
    accountBalance(readState(f.tenant), s.customers[0]).debt,
    s.readings[1].credit,
  );
});
test("combined cumulative credit rejection leaves all rows and media unposted", () => {
  const f = batchFixture();
  const before = readState(f.tenant);
  const readings = f.rows.map((row, index) => ({
    ...row,
    closing: String((index ? 2000 : 1000) + 60),
    evidence: "iVBORw0KGgo=",
  }));
  assert.throws(
    () =>
      execute(f.manager, "station-readings", {
        paymentScope: "combined",
        readings,
        credit: "12000",
        customer: f.customer,
      }),
    /Nozzle 2:.*Insufficient/,
  );
  assert.deepEqual(readState(f.tenant), before);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM media WHERE tenant=?").get(f.tenant)
      ?.n,
    0,
  );
});
test("pooled payments exclude previously billed fleet credit, including zero remaining sales on a nozzle", () => {
  const f = batchFixture();
  execute(f.owner, "vehicle", {
    customer: f.customer,
    registration: "MH12POOL",
  });
  execute(f.owner, "driver", { customer: f.customer, name: "Driver" });
  let s = readState(f.tenant);
  execute(f.owner, "credential", {
    customer: f.customer,
    vehicle: s.vehicles[0].id,
    driver: s.drivers[0].id,
  });
  s = readState(f.tenant);
  execute(f.operator, "reserve", {
    nozzle: f.nozzle,
    product: f.product,
    token: s.credentials[0].token,
    amount: "500",
  });
  s = readState(f.tenant);
  execute(f.operator, "commit", {
    reservation: s.reservations[0].id,
    quantity: "5",
  });
  execute(f.manager, "station-readings", {
    paymentScope: "combined",
    readings: [{ ...f.rows[0], closing: "1005" }, f.rows[1]],
    cash: "300",
    upi: "200",
    card: "100",
    credit: "400",
    customer: f.customer,
  });
  s = readState(f.tenant);
  assert.equal(s.readings[0].fleetCredit, 50000);
  assert.equal(s.readings[0].cash + s.readings[0].digital, 0);
  assert.equal(s.readings[1].credit, 40000);
  assert.equal(accountBalance(s, s.customers[0]).debt, 90000);
  assert.equal(
    s.accounting.reduce((sum, job) => sum + job.amount, 0),
    150000,
  );
});
after(() => {
  db.close();
  rmSync(temp, { recursive: true, force: true });
});

test("short and excess readings retain actual payments, notify only owner and hold export/bank matching until approval", async () => {
  const { availableDigitalReceipts } = await import("../src/lib/reporting");
  for (const cash of ["400", "600"]) {
    const f = fixture();
    const request = randomUUID();
    const entry = input(f, {
      cash,
      digital: "0",
      upi: "250",
      card: "50",
      credit: "200",
      request,
    });
    execute(f.manager, "station-reading", entry);
    execute(f.manager, "station-reading", entry);
    let s = readState(f.tenant),
      r = s.readings[0];
    assert.equal(s.readings.length, 1);
    assert.equal(r.sale, 100000);
    assert.equal(r.cash, Number(cash) * 100);
    assert.equal(r.approval?.status, "pending");
    assert.equal(bookStock(s, f.tank), 9990);
    assert.equal(s.nozzles[0].meter, 1010);
    assert.equal(s.alerts.length, 1);
    assert.equal(s.alerts[0].ownerOnly, true);
    assert.equal(s.alerts[0].reading, r.id);
    assert.match(
      s.alerts[0].text,
      cash === "400" ? /Shortage ₹100.00/ : /Excess ₹100.00/,
    );
    assert.ok(s.accounting.every((job) => !eligible(s, job)));
    assert.equal(availableDigitalReceipts(s).length, 0);
    execute(f.owner, "settlement", {
      reference: "BANK",
      gross: "300",
      fee: "0",
      refund: "0",
      net: "300",
    });
    s = readState(f.tenant);
    const collectionIds = r.collections
      .filter((c) => c.channel === "digital")
      .map((c) => c.id)
      .join(",");
    assert.throws(
      () =>
        execute(f.owner, "match-settlement", {
          settlement: s.settlements[0].id,
          collections: collectionIds,
        }),
      /unavailable/,
    );
    const approval = {
      reading: r.id,
      revision: r.revision,
      note: "Verified collections against POS",
      request: randomUUID(),
    };
    assert.throws(
      () => execute(f.manager, "station-reading-approve", approval),
      /owner access/,
    );
    assert.throws(
      () => execute(f.operator, "station-reading-approve", approval),
      /owner access/,
    );
    assert.throws(
      () => execute(f.manager, "read-alert", { alert: s.alerts[0].id }),
      /Owner access/,
    );
    assert.throws(
      () =>
        execute(f.owner, "station-reading-approve", {
          ...approval,
          note: "",
          request: randomUUID(),
        }),
      /Enter text/,
    );
    execute(f.owner, "add-outlet", { name: "Other" });
    const other = readState(f.tenant).outlets[1].id;
    assert.throws(
      () =>
        execute(
          { ...f.owner, outlet: other },
          "station-reading-approve",
          approval,
        ),
      /not found/,
    );
    execute(f.manager, "station-reading", input(f, { closing: "1020" }));
    execute(f.owner, "station-reading-approve", approval);
    execute(f.owner, "station-reading-approve", approval);
    s = readState(f.tenant);
    r = s.readings[0];
    assert.equal(r.approval?.status, "approved");
    assert.equal(r.approval?.by, f.owner.id);
    assert.equal(r.history.length, 1);
    assert.equal(JSON.parse(r.history[0].snapshot).approval.status, "pending");
    assert.equal(s.alerts[0].read, true);
    assert.ok(s.accounting.every((job) => eligible(s, job)));
    assert.equal(
      availableDigitalReceipts(s).filter((c) => c.shift === `reading:${r.id}`)
        .length,
      2,
    );
    for (const job of s.accounting)
      assert.equal(
        [
          ...voucherXML(s, job).matchAll(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g),
        ].reduce((sum, m) => sum + Math.round(Number(m[1]) * 100), 0),
        0,
      );
    execute(f.owner, "match-settlement", {
      settlement: s.settlements[0].id,
      collections: collectionIds,
    });
    assert.equal(readState(f.tenant).settlements[0].status, "matched");
    assert.throws(
      () =>
        execute(f.owner, "station-reading-approve", {
          ...approval,
          request: randomUUID(),
        }),
      /changed/,
    );
  }
});

test("combined mismatch creates one owner alert and one atomic approval for all nozzle records", () => {
  const f = batchFixture();
  const entry = {
    paymentScope: "combined",
    readings: f.rows,
    cash: "1999.99",
    request: randomUUID(),
  };
  execute(f.manager, "station-readings", entry);
  execute(f.manager, "station-readings", entry);
  let s = readState(f.tenant);
  assert.equal(s.readings.length, 2);
  assert.equal(
    s.readings.reduce((sum, r) => sum + r.sale, 0),
    200000,
  );
  assert.equal(
    s.readings.reduce((sum, r) => sum + r.cash, 0),
    199999,
  );
  assert.ok(s.readings.every((r) => r.approval?.status === "pending"));
  assert.equal(s.alerts.length, 1);
  assert.match(s.alerts[0].text, /2 nozzles.*Shortage ₹0.01/);
  assert.ok(s.accounting.every((j) => !eligible(s, j)));
  const r = s.readings[0];
  assert.throws(
    () =>
      execute(f.owner, "station-reading-correct", {
        reading: r.id,
        revision: 0,
      }),
    /Approve the batch/,
  );
  execute(f.owner, "station-reading-approve", {
    reading: r.id,
    revision: 0,
    note: "Accepted rounding variance",
    request: randomUUID(),
  });
  s = readState(f.tenant);
  assert.ok(
    s.readings.every(
      (r) =>
        r.approval?.status === "approved" &&
        r.revision === 1 &&
        r.history.length === 1,
    ),
  );
  assert.ok(s.accounting.every((j) => eligible(s, j)));
  assert.equal(s.alerts[0].read, true);
  assert.equal(
    s.accounting.reduce((sum, j) => sum + (j.difference ?? 0), 0),
    1,
  );
});

test("owner correcting a pending single reading clears or replaces the approval with audit snapshots", () => {
  const f = fixture();
  execute(f.manager, "station-reading", input(f, { cash: "400" }));
  let s = readState(f.tenant),
    r = s.readings[0];
  execute(f.owner, "station-reading-correct", {
    reading: r.id,
    revision: 0,
    closing: "1010",
    cash: "500",
    upi: "300",
    card: "0",
    credit: "200",
    customer: f.customer,
    reference: r.reference,
    reason: "Cash input corrected",
  });
  s = readState(f.tenant);
  r = s.readings[0];
  assert.equal(r.approval, undefined);
  assert.equal(s.alerts[0].read, true);
  assert.equal(JSON.parse(r.history[0].snapshot).approval.status, "pending");
  assert.ok(s.accounting.every((j) => eligible(s, j)));
  assert.equal(
    s.accounting.reduce((sum, j) => sum + j.amount, 0),
    100000,
  );
  assert.equal(
    s.accounting.reduce((sum, j) => sum + (j.difference ?? 0), 0),
    0,
  );
  execute(f.owner, "station-reading-correct", {
    reading: r.id,
    revision: 1,
    closing: "1010",
    cash: "500",
    upi: "310",
    card: "0",
    credit: "200",
    customer: f.customer,
    reference: r.reference,
    reason: "POS statement updated",
  });
  s = readState(f.tenant);
  assert.equal(s.readings[0].approval?.status, "pending");
  assert.equal(s.alerts.filter((a) => !a.read).length, 1);
  assert.ok(s.accounting.every((j) => !eligible(s, j)));
  assert.equal(
    s.accounting.reduce((sum, j) => sum + (j.difference ?? 0), 0),
    -1000,
  );
});

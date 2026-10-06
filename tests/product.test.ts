import { DatabaseSync } from "node:sqlite";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
const temp = mkdtempSync(join(tmpdir(), "pump-product-"));
process.env.PUMP_LEDGER_DB = join(temp, "test.sqlite");
const { db, createTenant, readState, users } = await import("../src/lib/store");
const { execute } = await import("../src/lib/service");
const {
  accountBalance,
  bookStock,
  bowserStock,
  shiftTotals,
  pointsBalance,
  valueFor,
  numberInput,
  ownShift,
} = await import("../src/lib/domain");
const { csv, tallyEnvelope, voucherXML } =
  await import("../src/lib/accounting");
function fixture(observe = true) {
  const tenant = randomUUID();
  createTenant(tenant);
  const owner = {
    id: randomUUID(),
    tenant,
    name: "Owner",
    role: "owner" as const,
  };
  const operator = {
    id: randomUUID(),
    tenant,
    name: "Operator",
    role: "operator" as const,
  };
  for (const a of [owner, operator])
    db.prepare(
      "INSERT INTO users(id,tenant,name,role,email,password) VALUES(?,?,?,?,?,?)",
    ).run(
      a.id,
      tenant,
      a.name,
      a.role,
      `${a.id}@local.test`,
      "not-a-login-password",
    );
  execute(owner, "product", { name: "Petrol", price: "100", unit: "L" });
  const p = readState(tenant).products[0];
  execute(owner, "tank", {
    name: "Tank",
    product: p.id,
    capacity: "20000",
    opening: "10000",
  });
  const tank = readState(tenant).tanks[0];
  execute(owner, "nozzle", { name: "Nozzle", tank: tank.id, meter: "1000" });
  execute(owner, "start", { name: "Morning", operator: operator.id });
  let sh = readState(tenant).shifts[0];
  if (observe) {
    execute(operator, "opening", {
      shift: sh.id,
      nozzle: sh.lines[0].nozzle,
      observed: "1000",
    });
    sh = readState(tenant).shifts[0];
  }
  return { tenant, owner, operator, p, tank, sh, nozzle: sh.lines[0].nozzle };
}
function customer(
  f: ReturnType<typeof fixture>,
  model = "postpaid",
  limit = "10000",
) {
  execute(f.owner, "customer", { name: "Fleet", model, limit });
  return readState(f.tenant).customers[0];
}
function identity(f: ReturnType<typeof fixture>, c: string) {
  execute(f.owner, "vehicle", { customer: c, registration: "MH12AB1234" });
  execute(f.owner, "driver", { customer: c, name: "Driver" });
  let s = readState(f.tenant);
  execute(f.owner, "credential", {
    customer: c,
    vehicle: s.vehicles[0].id,
    driver: s.drivers[0].id,
  });
  return readState(f.tenant).credentials[0];
}
test("Pump 1 and Pump 2 retain independent complete details", () => {
  const f = fixture();
  execute(f.owner, "configure", {
    name: "Business",
    outlet: "Pump 1",
    address: "Road 1",
    city: "Pune",
    state: "Maharashtra",
    pincode: "411045",
    omc: "IOCL",
    gstin: "27ABCDE1234F1Z5",
    phone: "9999999999",
  });
  execute(f.owner, "add-outlet", {
    name: "Pump 2",
    address: "Road 2",
    city: "Mumbai",
    state: "Maharashtra",
    pincode: "400001",
    omc: "HPCL",
    phone: "8888888888",
  });
  const org = readState(f.tenant);
  assert.deepEqual(
    org.outlets.map((o) => o.name),
    ["Pump 1", "Pump 2"],
  );
  assert.equal(org.outlets[0].address, "Road 1");
  assert.equal(org.outlets[1].pincode, "400001");
  assert.equal(readState(f.tenant, org.outlets[1].id).tanks.length, 0);
  assert.equal(readState(f.tenant, "main").tanks.length, 1);
  const second = { ...f.owner, outlet: org.outlets[1].id };
  execute(second, "configure", {
    name: "Business",
    outlet: "Pump 2 updated",
    address: "New Road 2",
    pincode: "400001",
  });
  assert.equal(readState(f.tenant).outlets[0].name, "Pump 1");
  assert.equal(readState(f.tenant).outlets[1].address, "New Road 2");
});
test("cross-outlet records and forged staff roles are rejected", () => {
  const f = fixture();
  execute(f.owner, "add-outlet", { name: "Second" });
  const o = readState(f.tenant).outlets[1].id;
  assert.throws(
    () =>
      execute({ ...f.operator, outlet: o }, "reading", {
        shift: f.sh.id,
        nozzle: f.nozzle,
        closing: "1010",
        testing: "0",
        returned: "0",
      }),
    /denied/,
  );
  assert.throws(
    () =>
      execute({ ...f.operator, role: "owner" }, "product", {
        name: "Bad",
        price: "1",
      }),
    /authorized/,
  );
  assert.throws(
    () =>
      execute({ ...f.owner, outlet: o }, "reading", {
        shift: f.sh.id,
        nozzle: f.nozzle,
        closing: "1010",
        testing: "0",
        returned: "0",
      }),
    /not found/,
  );
});
test("validation rolls back without replacing existing station data", () => {
  const f = fixture(),
    before = JSON.stringify(readState(f.tenant));
  assert.throws(
    () => execute(f.owner, "add-outlet", { name: "Bad", pincode: "123" }),
    /6 digits/,
  );
  assert.equal(JSON.stringify(readState(f.tenant)), before);
});
test("closed shift can be corrected and duplicate receipts cannot double-post", () => {
  const f = fixture();
  execute(f.operator, "reading", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    closing: "1010",
    testing: "0",
    returned: "0",
  });
  execute(f.owner, "close", { shift: f.sh.id });
  execute(f.owner, "reading", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    closing: "1011",
    testing: "0",
    returned: "0",
    reason: "Corrected meter photograph",
  });
  assert.equal(shiftTotals(readState(f.tenant).shifts[0]).sale, 110000);
  execute(f.owner, "collection", {
    shift: f.sh.id,
    operator: f.operator.id,
    channel: "cash",
    amount: "1000",
    reference: "Receipt1",
  });
  assert.throws(
    () =>
      execute(f.owner, "collection", {
        shift: f.sh.id,
        operator: f.operator.id,
        channel: "cash",
        amount: "1000",
        reference: "Receipt1",
      }),
    /already/,
  );
  assert.equal(readState(f.tenant).shifts[0].collections?.length, 1);
});
test("stale shift revisions fail rather than overwrite newer evidence", () => {
  const f = fixture();
  execute(f.operator, "reading", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    closing: "1010",
    testing: "0",
    returned: "0",
    revision: f.sh.revision,
  });
  assert.throws(
    () =>
      execute(f.operator, "reading", {
        shift: f.sh.id,
        nozzle: f.nozzle,
        closing: "1020",
        testing: "0",
        returned: "0",
        revision: f.sh.revision,
      }),
    /another session/,
  );
  assert.equal(readState(f.tenant).shifts[0].lines[0].closing, 1010);
});
test("idempotency keys reject different payloads", () => {
  const f = fixture();
  execute(f.owner, "expense", {
    name: "Power",
    category: "Utilities",
    amount: "50",
    request: "abc",
  });
  execute(f.owner, "expense", {
    name: "Power",
    category: "Utilities",
    amount: "50",
    request: "abc",
  });
  assert.equal(readState(f.tenant).expenses.length, 1);
  assert.throws(
    () =>
      execute(f.owner, "expense", {
        name: "Power",
        category: "Utilities",
        amount: "60",
        request: "abc",
      }),
    /Submission changed/,
  );
});
test("prepaid receipts increase funds; sales consume them, not duplicate revenue", () => {
  const f = fixture(),
    c = customer(f, "prepaid");
  execute(f.owner, "customer-payment", {
    customer: c.id,
    amount: "1000",
    reference: "ADV1",
  });
  assert.equal(accountBalance(readState(f.tenant), c).balance, 100000);
  execute(f.owner, "collection", {
    shift: f.sh.id,
    operator: f.operator.id,
    channel: "credit",
    customer: c.id,
    amount: "300",
    reference: "Fuel1",
  });
  const b = accountBalance(readState(f.tenant), c);
  assert.equal(b.balance, 70000);
  assert.equal(b.debt, 0);
  assert.equal(readState(f.tenant).creditEvents.length, 2);
  assert.throws(
    () =>
      execute(f.owner, "customer-payment", {
        customer: c.id,
        amount: "1000",
        reference: "ADV1",
      }),
    /already/,
  );
});
test("credit reservations enforce available limits and release cancellation", () => {
  const f = fixture(),
    c = customer(f, "postpaid", "100"),
    q = identity(f, c.id);
  execute(f.operator, "reserve", {
    shift: f.sh.id,
    token: q.token,
    product: f.p.id,
    amount: "80",
  });
  assert.equal(accountBalance(readState(f.tenant), c).available, 2000);
  assert.throws(
    () =>
      execute(f.operator, "reserve", {
        shift: f.sh.id,
        token: q.token,
        product: f.p.id,
        amount: "30",
      }),
    /Insufficient/,
  );
  execute(f.operator, "cancel-reservation", {
    reservation: readState(f.tenant).reservations[0].id,
  });
  assert.equal(accountBalance(readState(f.tenant), c).available, 10000);
});
test("QR fueling applies discount once and prevents replay", () => {
  const f = fixture(),
    c = customer(f),
    q = identity(f, c.id);
  execute(f.owner, "customer-settings", {
    customer: c.id,
    active: "yes",
    limit: "10000",
    threshold: "0",
    mode: "percent",
    value: "10",
  });
  execute(f.operator, "reserve", {
    shift: f.sh.id,
    token: q.token,
    product: f.p.id,
    amount: "1000",
  });
  const r = readState(f.tenant).reservations[0];
  execute(f.operator, "commit", { reservation: r.id, quantity: "10" });
  assert.throws(
    () => execute(f.operator, "commit", { reservation: r.id, quantity: "10" }),
    /already used/,
  );
  execute(f.operator, "reading", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    closing: "1010",
    testing: "0",
    returned: "0",
  });
  const s = readState(f.tenant);
  assert.equal(s.creditEvents[0].amount, 90000);
  assert.equal(s.creditEvents[0].discount, 10000);
  assert.equal(shiftTotals(s.shifts[0]).sale, 90000);
  assert.equal(shiftTotals(s.shifts[0]).credit, 90000);
});
test("revocation invalidates pending authorization", () => {
  const f = fixture(),
    c = customer(f),
    q = identity(f, c.id);
  execute(f.operator, "reserve", {
    shift: f.sh.id,
    token: q.token,
    product: f.p.id,
    amount: "1000",
  });
  const r = readState(f.tenant).reservations[0];
  execute(f.owner, "revoke-credential", { credential: q.id });
  assert.throws(
    () => execute(f.operator, "commit", { reservation: r.id, quantity: "1" }),
    /already used/,
  );
  assert.equal(readState(f.tenant).creditEvents.length, 0);
});
test("customer roles cannot change another account or staff operations", () => {
  const f = fixture(),
    c = customer(f);
  const fleet = {
    id: randomUUID(),
    tenant: f.tenant,
    name: "Customer",
    role: "fleet" as const,
    customerId: c.id,
  };
  db.prepare(
    "INSERT INTO users(id,tenant,name,role,email,password,customer_id) VALUES(?,?,?,?,?,?,?)",
  ).run(
    fleet.id,
    f.tenant,
    fleet.name,
    fleet.role,
    `${fleet.id}@local.test`,
    "x",
    c.id,
  );
  execute(f.owner, "customer", {
    name: "Other fleet",
    model: "postpaid",
    limit: "100",
  });
  const other = readState(f.tenant).customers[1];
  assert.throws(
    () =>
      execute(fleet, "vehicle", {
        customer: other.id,
        registration: "MH99ABC",
      }),
    /not available/,
  );
  assert.throws(
    () =>
      execute(fleet, "expense", {
        name: "Bad",
        category: "Other",
        amount: "1",
      }),
    /access required/,
  );
});
test("loyalty earn retry, redemption, fulfillment and reversal preserve balance", () => {
  const f = fixture();
  execute(f.owner, "loyalty-config", {
    enabled: "yes",
    rate: "1",
    value: "0.10",
    minimum: "10",
    expiryDays: "365",
    goldSpend: "5000",
    goldVisits: "20",
    referralPoints: "100",
  });
  execute(f.owner, "member", { name: "Member", phone: "9999999999" });
  const m = readState(f.tenant).members[0];
  execute(f.operator, "earn", {
    shift: f.sh.id,
    member: m.id,
    amount: "100",
    reference: "PUR1",
  });
  assert.throws(
    () =>
      execute(f.operator, "earn", {
        shift: f.sh.id,
        member: m.id,
        amount: "100",
        reference: "PUR1",
      }),
    /already/,
  );
  execute(f.owner, "redeem", {
    member: m.id,
    points: "50",
    reference: "Gift1",
  });
  assert.equal(pointsBalance(readState(f.tenant), m.id), 50);
  assert.throws(
    () =>
      execute(f.owner, "redeem", {
        member: m.id,
        points: "60",
        reference: "Gift2",
      }),
    /above/,
  );
  const redemption = readState(f.tenant).rewards.find(
    (e) => e.kind === "redeem",
  )!;
  execute(f.owner, "fulfill-reward", { event: redemption.id });
  execute(f.owner, "reverse-reward", {
    event: redemption.id,
    reason: "Cancelled reward",
  });
  assert.equal(pointsBalance(readState(f.tenant), m.id), 100);
  assert.throws(
    () =>
      execute(f.owner, "reverse-reward", {
        event: redemption.id,
        reason: "Again",
      }),
    /already/,
  );
});
test("settlement imports are all-or-nothing and net reconciles", () => {
  const f = fixture();
  assert.throws(
    () =>
      execute(f.owner, "settlement-import", {
        csv: "reference,gross,fee,refund,net\nA,100,1,0,99\nB,100,1,0,98",
      }),
    /net/,
  );
  assert.equal(readState(f.tenant).settlements.length, 0);
  execute(f.owner, "settlement-import", {
    csv: "reference,gross,fee,refund,net\nA,100,1,0,99",
  });
  assert.equal(readState(f.tenant).settlements.length, 1);
});
test("digital receipt matching cannot duplicate gross or use wrong channel", () => {
  const f = fixture();
  execute(f.owner, "collection", {
    shift: f.sh.id,
    operator: f.operator.id,
    channel: "digital",
    amount: "100",
    reference: "D1",
  });
  execute(f.owner, "settlement", {
    reference: "S1",
    gross: "100",
    fee: "1",
    refund: "0",
    net: "99",
  });
  let s = readState(f.tenant);
  const ids = s.shifts[0].collections![0].id;
  execute(f.owner, "match-settlement", {
    settlement: s.settlements[0].id,
    collections: ids,
  });
  assert.equal(readState(f.tenant).settlements[0].status, "matched");
  execute(f.owner, "settlement", {
    reference: "S2",
    gross: "100",
    fee: "0",
    refund: "0",
    net: "100",
  });
  assert.throws(
    () =>
      execute(f.owner, "match-settlement", {
        settlement: readState(f.tenant).settlements[1].id,
        collections: ids,
      }),
    /already matched/,
  );
});
test("calibration and historical measurement compare contemporaneous book positions", () => {
  const f = fixture();
  execute(f.owner, "calibration", {
    tank: f.tank.id,
    points: "0,0\n200,20000",
    reserve: "1000",
  });
  execute(f.owner, "measurement", {
    tank: f.tank.id,
    method: "dip",
    height: "100",
  });
  let s = readState(f.tenant);
  assert.equal(s.measurements[0].volume, 10000);
  assert.equal(s.measurements[0].book, 10000);
  execute(f.owner, "delivery", {
    tank: f.tank.id,
    quantity: "1000",
    reference: "DEL1",
  });
  s = readState(f.tenant);
  assert.equal(s.measurements[0].book, 10000);
  assert.equal(bookStock(s, f.tank.id), 11000);
  assert.throws(
    () =>
      execute(f.owner, "delivery", {
        tank: f.tank.id,
        quantity: "1000",
        reference: "DEL1",
      }),
    /already/,
  );
});
test("bowser transfers conserve stock and delivery posts exactly one sale", () => {
  const f = fixture(),
    c = customer(f);
  execute(f.owner, "bowser", {
    name: "Bowser",
    product: f.p.id,
    capacity: "1000",
  });
  let s = readState(f.tenant),
    b = s.bowsers[0];
  execute(f.owner, "transfer", {
    tank: f.tank.id,
    bowser: b.id,
    quantity: "500",
  });
  s = readState(f.tenant);
  assert.equal(bookStock(s, f.tank.id), 9500);
  assert.equal(bowserStock(s, b.id), 500);
  assert.equal(s.creditEvents.length, 0);
  execute(f.owner, "order", {
    customer: c.id,
    bowser: b.id,
    quantity: "100",
    price: "100",
    address: "Factory",
    driver: "Driver",
  });
  const order = readState(f.tenant).orders[0];
  execute(f.owner, "deliver-order", {
    order: order.id,
    proof: "Received by customer",
  });
  s = readState(f.tenant);
  assert.equal(bowserStock(s, b.id), 400);
  assert.equal(s.creditEvents.length, 1);
  assert.throws(
    () =>
      execute(f.owner, "deliver-order", { order: order.id, proof: "Again" }),
    /already/,
  );
});
test("open investigations block sign-off; reopen preserves approval snapshot", () => {
  const f = fixture();
  execute(f.operator, "reading", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    closing: "1010",
    testing: "0",
    returned: "0",
  });
  execute(f.operator, "handover", {
    shift: f.sh.id,
    cash: "1000",
    digital: "0",
    credit: "0",
  });
  execute(f.owner, "review", {
    shift: f.sh.id,
    operator: f.operator.id,
    checked: "yes",
    cash: "1000",
    digital: "0",
    credit: "0",
  });
  execute(f.owner, "close", { shift: f.sh.id });
  execute(f.owner, "issue", {
    shift: f.sh.id,
    area: "stock",
    description: "Check tank",
    assignee: "Manager",
  });
  let s = readState(f.tenant);
  execute(f.owner, "review", {
    shift: f.sh.id,
    operator: f.operator.id,
    checked: "yes",
    cash: "1000",
    digital: "0",
    credit: "0",
  });
  assert.throws(
    () => execute(f.owner, "approve", { shift: f.sh.id }),
    /investigations/,
  );
  execute(f.owner, "resolve", {
    shift: f.sh.id,
    issue: s.shifts[0].issues![0].id,
    resolution: "Measured correctly",
  });
  execute(f.owner, "approve", { shift: f.sh.id });
  const report = readState(f.tenant).shifts[0].report;
  execute(f.owner, "reopen", {
    shift: f.sh.id,
    reason: "Correction requested",
  });
  s = readState(f.tenant);
  assert.equal(s.shifts[0].history![0].snapshot, report);
  assert.equal(s.shifts[0].status, "closed");
  assert.equal(s.shifts[0].handovers[0].checked, false);
});
test("decimal price arithmetic and CSV/XML escaping", () => {
  assert.equal(valueFor(0.1, 0.1), 1);
  assert.equal(valueFor(10.001, 104.21), 104220);
  assert.equal(numberInput("20", 0), 20);
  assert.throws(() => numberInput("20.1", 0));
  assert.ok(csv([['=HYPERLINK("x")', "safe"]]).includes("'=HYPERLINK"));
  const f = fixture();
  execute(f.owner, "expense", {
    name: "Power",
    category: "Utilities",
    amount: "10",
  });
  const s = readState(f.tenant);
  const output = tallyEnvelope(s, s.accounting);
  assert.ok(output.includes("<GUID>"));
  assert.ok(output.includes("<AMOUNT>-10.00</AMOUNT>"));
});
test("operator dashboards exclude other operators financial data", () => {
  const f = fixture();
  const shift = {
    ...f.sh,
    collections: undefined,
    lines: [
      { ...f.sh.lines[0], closing: 1010 },
      { ...f.sh.lines[0], operator: "other", closing: 1100 },
    ],
    handovers: [
      {
        operator: f.operator.id,
        cash: 100000,
        digital: 0,
        credit: 0,
        customer: "",
        checked: false,
      },
      {
        operator: "other",
        cash: 1000000,
        digital: 0,
        credit: 0,
        customer: "",
        checked: false,
      },
    ],
  };
  const totals = shiftTotals(ownShift(shift, f.operator));
  assert.equal(totals.sale, 100000);
  assert.equal(totals.rows.length, 1);
  assert.equal(totals.collections, 100000);
});
test("reversed pending rewards cannot be fulfilled or create negative savings", () => {
  const f = fixture();
  execute(f.owner, "loyalty-config", {
    enabled: "yes",
    rate: "1",
    value: "0.10",
    minimum: "10",
    expiryDays: "365",
    goldSpend: "5000",
    goldVisits: "20",
    referralPoints: "100",
  });
  execute(f.owner, "member", { name: "Member", phone: "9999999999" });
  const m = readState(f.tenant).members[0];
  execute(f.operator, "earn", {
    shift: f.sh.id,
    member: m.id,
    amount: "100",
    reference: "PUR1",
  });
  execute(f.owner, "redeem", {
    member: m.id,
    points: "30",
    reference: "GIFT1",
  });
  const event = readState(f.tenant).rewards.find((e) => e.kind === "redeem")!;
  execute(f.owner, "reverse-reward", {
    event: event.id,
    reason: "Customer cancelled",
  });
  assert.throws(
    () => execute(f.owner, "fulfill-reward", { event: event.id }),
    /reversed/,
  );
  const events = readState(f.tenant).rewards;
  assert.equal(
    events.filter((e) => e.fulfilled).reduce((sum, e) => sum + e.savings, 0),
    0,
  );
  assert.equal(pointsBalance(readState(f.tenant), m.id), 100);
  assert.throws(
    () =>
      execute(f.owner, "redeem", {
        member: m.id,
        points: "30",
        reference: "GIFT1",
      }),
    /already recorded/,
  );
});
test("staff outlet revocation and deactivation invalidate existing actors", () => {
  const f = fixture();
  execute(f.owner, "staff-access", {
    user: f.operator.id,
    active: "yes",
    outletId: "main",
    mode: "remove",
  });
  assert.throws(
    () =>
      execute(f.operator, "opening", {
        shift: f.sh.id,
        nozzle: f.nozzle,
        observed: "1000",
      }),
    /denied/,
  );
  execute(f.owner, "staff-access", {
    user: f.operator.id,
    active: "yes",
    outletId: "main",
    mode: "add",
  });
  execute(f.operator, "opening", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    observed: "1000",
  });
  execute(f.owner, "staff-access", { user: f.operator.id, active: "no" });
  assert.throws(
    () =>
      execute(f.operator, "reading", {
        shift: f.sh.id,
        nozzle: f.nozzle,
        closing: "1010",
        testing: "0",
        returned: "0",
      }),
    /authorized/,
  );
  execute(f.owner, "staff-access", {
    user: f.operator.id,
    active: "yes",
    outletId: "main",
  });
  assert.ok(users(f.tenant).some((u) => u.id === f.operator.id));
});
test("cash and digital exports balance independently and preserve correction signs", () => {
  const f = fixture();
  execute(f.operator, "reading", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    closing: "1010",
    testing: "0",
    returned: "0",
  });
  execute(f.operator, "handover", {
    shift: f.sh.id,
    cash: "900",
    digital: "90",
    credit: "0",
  });
  execute(f.owner, "review", {
    shift: f.sh.id,
    operator: f.operator.id,
    checked: "yes",
    cash: "900",
    digital: "90",
    credit: "0",
  });
  execute(f.owner, "close", { shift: f.sh.id });
  execute(f.owner, "approve", {
    shift: f.sh.id,
    acknowledge: "yes",
    note: "Acknowledged ten rupee shortage",
  });
  let state = readState(f.tenant),
    job = state.accounting.find((j) => j.kind === "station-sales")!;
  assert.equal(job.cash, 90000);
  assert.equal(job.digital, 9000);
  assert.equal(job.difference, 1000);
  const output = voucherXML(state, job);
  assert.ok(output.includes("<LEDGERNAME>Digital Clearing</LEDGERNAME>"));
  assert.ok(output.includes("<LEDGERNAME>Cash Differences</LEDGERNAME>"));
  const amounts = [...output.matchAll(/<AMOUNT>(-?[0-9.]+)<\/AMOUNT>/g)].map(
    (m) => Math.round(Number(m[1]) * 100),
  );
  assert.equal(
    amounts.reduce((a, b) => a + b, 0),
    0,
  );
  execute(f.owner, "reopen", { shift: f.sh.id, reason: "Correction" });
  state = readState(f.tenant);
  const reversal = state.accounting.find(
    (j) => j.kind === "station-sales-reversal",
  )!;
  assert.equal(reversal.cash, -90000);
  assert.ok(
    voucherXML(state, reversal).includes(
      "<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>900.00</AMOUNT>",
    ),
  );
});
test("consistent backup restores state, audit and idempotency records", () => {
  const f = fixture();
  execute(f.owner, "expense", {
    name: "Backup expense",
    category: "Utilities",
    amount: "12",
    request: "backup-event",
  });
  const destination = join(temp, "restore-check.sqlite");
  db.exec(`VACUUM INTO '${destination.replaceAll("'", "''")}'`);
  const restored = new DatabaseSync(destination, { readOnly: true });
  try {
    const state = restored
      .prepare("SELECT state FROM tenants WHERE id=?")
      .get(f.tenant) as { state: string };
    assert.equal(JSON.parse(state.state).expenses[0].amount, 1200);
    assert.ok(
      Number(
        restored
          .prepare("SELECT count(*) AS n FROM audit WHERE tenant=?")
          .get(f.tenant)!.n,
      ) > 0,
    );
    assert.equal(
      restored
        .prepare("SELECT id FROM requests WHERE tenant=? AND id=?")
        .get(f.tenant, "backup-event")!.id,
      "backup-event",
    );
  } finally {
    restored.close();
  }
});
test("matched digital receipts require an audited return before voiding", () => {
  const f = fixture();
  execute(f.owner, "collection", {
    shift: f.sh.id,
    operator: f.operator.id,
    channel: "digital",
    amount: "100",
    reference: "D1",
  });
  execute(f.owner, "settlement", {
    reference: "S1",
    gross: "100",
    fee: "0",
    refund: "0",
    net: "100",
  });
  const state = readState(f.tenant),
    receipt = state.shifts[0].collections![0],
    settlement = state.settlements[0];
  execute(f.owner, "match-settlement", {
    settlement: settlement.id,
    collections: receipt.id,
  });
  assert.throws(
    () =>
      execute(f.owner, "void-collection", {
        shift: f.sh.id,
        collection: receipt.id,
        reason: "Wrong amount",
      }),
    /Return the matched settlement/,
  );
  execute(f.owner, "unmatch-settlement", {
    settlement: settlement.id,
    reason: "Incorrect provider receipt",
  });
  execute(f.owner, "void-collection", {
    shift: f.sh.id,
    collection: receipt.id,
    reason: "Wrong amount",
  });
  assert.equal(readState(f.tenant).settlements[0].status, "unmatched");
  assert.equal(readState(f.tenant).shifts[0].collections![0].voided, true);
});
test("pending fleet dispensing authorization blocks shift closure", () => {
  const f = fixture(),
    c = customer(f),
    q = identity(f, c.id);
  execute(f.operator, "reading", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    closing: "1010",
    testing: "0",
    returned: "0",
  });
  execute(f.operator, "reserve", {
    shift: f.sh.id,
    token: q.token,
    product: f.p.id,
    amount: "100",
  });
  assert.throws(
    () => execute(f.owner, "close", { shift: f.sh.id }),
    /pending fueling/,
  );
  execute(f.operator, "cancel-reservation", {
    reservation: readState(f.tenant).reservations[0].id,
  });
  execute(f.owner, "close", { shift: f.sh.id });
  assert.equal(readState(f.tenant).shifts[0].status, "closed");
});
test("missing opening evidence remains a closure blocker", () => {
  const f = fixture(false);
  execute(f.operator, "reading", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    closing: "1010",
    testing: "0",
    returned: "0",
  });
  assert.throws(
    () => execute(f.owner, "close", { shift: f.sh.id }),
    /observed opening/,
  );
  execute(f.operator, "opening", {
    shift: f.sh.id,
    nozzle: f.nozzle,
    observed: "1000",
  });
  execute(f.owner, "close", { shift: f.sh.id });
  assert.equal(readState(f.tenant).shifts[0].status, "closed");
});
test("empty station deletion preserves other stations and requires name confirmation", () => {
  const f = fixture();
  execute(f.owner, "add-outlet", { name: "Disposable" });
  const station = readState(f.tenant).outlets[1];
  assert.throws(
    () =>
      execute(f.owner, "delete-outlet", {
        station: station.id,
        confirmName: "Wrong",
      }),
    /current station name/,
  );
  execute(f.owner, "delete-outlet", {
    station: station.id,
    confirmName: station.name,
    revision: 0,
  });
  assert.equal(readState(f.tenant).outlets.length, 1);
  assert.equal(readState(f.tenant).shifts[0].id, f.sh.id);
  assert.throws(
    () =>
      execute(f.owner, "delete-outlet", {
        station: "main",
        confirmName: "My station",
      }),
    /at least one active/,
  );
});
test("station history is archived and restored rather than deleted", () => {
  const f = fixture();
  execute(f.owner, "add-outlet", { name: "Second" });
  assert.throws(
    () =>
      execute(f.owner, "delete-outlet", {
        station: "main",
        confirmName: "My station",
      }),
    /Archive/,
  );
  assert.throws(
    () =>
      execute(f.owner, "archive-outlet", {
        station: "main",
        confirmName: "My station",
        reason: "Closed",
      }),
    /sign off/,
  );
  const second = readState(f.tenant).outlets[1];
  execute(f.owner, "archive-outlet", {
    station: second.id,
    confirmName: second.name,
    reason: "Temporary closure",
  });
  assert.equal(readState(f.tenant).outlets[1].active, false);
  assert.throws(
    () =>
      execute({ ...f.owner, outlet: second.id }, "product", {
        name: "Petrol",
        price: "100",
        unit: "L",
      }),
    /archived/,
  );
  execute(f.owner, "restore-outlet", { station: second.id });
  assert.equal(readState(f.tenant).outlets[1].active, true);
});
test("station updates reject stale forms and cross-station edits", () => {
  const f = fixture();
  execute(f.owner, "configure", {
    name: "Business",
    outlet: "Renamed",
    station: "main",
    revision: 0,
    address: "First",
  });
  assert.throws(
    () =>
      execute(f.owner, "configure", {
        name: "Business",
        outlet: "Old",
        station: "main",
        revision: 0,
      }),
    /another session/,
  );
  assert.throws(
    () =>
      execute(f.owner, "configure", {
        name: "Business",
        outlet: "Wrong",
        station: "other",
        revision: 1,
      }),
    /being edited/,
  );
  assert.equal(readState(f.tenant).outlets[0].name, "Renamed");
});
test("fleet vehicle limits include reservations and driver deactivation releases them", () => {
  const f = fixture(),
    c = customer(f),
    credential = identity(f, c.id);
  execute(f.owner, "vehicle-limits", {
    vehicle: credential.vehicle,
    transactionLimit: "80",
    dailyLimit: "100",
  });
  assert.throws(
    () =>
      execute(f.operator, "reserve", {
        shift: f.sh.id,
        token: credential.token,
        product: f.p.id,
        amount: "90",
      }),
    /transaction limit/,
  );
  execute(f.operator, "reserve", {
    shift: f.sh.id,
    token: credential.token,
    product: f.p.id,
    amount: "70",
  });
  assert.throws(
    () =>
      execute(f.operator, "reserve", {
        shift: f.sh.id,
        token: credential.token,
        product: f.p.id,
        amount: "40",
      }),
    /daily limit/,
  );
  const reservation = readState(f.tenant).reservations[0];
  execute(f.operator, "commit", {
    reservation: reservation.id,
    quantity: "0.5",
  });
  execute(f.operator, "reserve", {
    shift: f.sh.id,
    token: credential.token,
    product: f.p.id,
    amount: "50",
  });
  execute(f.owner, "fleet-entity-status", {
    kind: "driver",
    entity: credential.driver,
    active: "no",
  });
  const state = readState(f.tenant);
  assert.equal(state.credentials[0].active, false);
  assert.equal(state.reservations[1].status, "cancelled");
  assert.throws(
    () =>
      execute(f.operator, "reserve", {
        shift: f.sh.id,
        token: credential.token,
        product: f.p.id,
        amount: "10",
      }),
    /revoked/,
  );
  execute(f.owner, "fleet-entity-status", {
    kind: "driver",
    entity: credential.driver,
    active: "yes",
  });
  assert.equal(readState(f.tenant).credentials[0].active, false);
});
after(() => {
  db.close();
  rmSync(temp, { recursive: true, force: true });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const directory = mkdtempSync(join(tmpdir(), "pump-tests-"));
process.env.PUMP_LEDGER_DB = join(directory, "test.sqlite");
const { db, createTenant, readState, hashPassword, checkPassword } =
  await import("../src/lib/store");
const { execute } = await import("../src/lib/service");
const { emptyState, shiftTotals, bookStock, numberInput } =
  await import("../src/lib/domain");
const owner = {
  id: "owner",
  tenant: "one",
  name: "Owner",
  role: "owner" as const,
};
const manager = {
  id: "manager",
  tenant: "one",
  name: "Manager",
  role: "supervisor" as const,
};
const operator = {
  id: "operator",
  tenant: "one",
  name: "Operator",
  role: "operator" as const,
};
const other = {
  id: "other",
  tenant: "two",
  name: "Other owner",
  role: "owner" as const,
};
createTenant("one");
createTenant("two");
for (const a of [owner, manager, operator, other])
  db.prepare(
    "INSERT INTO users(id,tenant,name,role,email,password) VALUES(?,?,?,?,?,?)",
  ).run(
    a.id,
    a.tenant,
    a.name,
    a.role,
    `${a.id}@test.local`,
    hashPassword("test-password"),
  );
test("passwords are salted and checked", () => {
  const h = hashPassword("secret");
  assert.ok(checkPassword("secret", h));
  assert.ok(!checkPassword("wrong", h));
  assert.notEqual(h, hashPassword("secret"));
});
test("setup, channel checks, stock outflow and owner approval", () => {
  execute(owner, "product", { name: "Petrol", price: "100", unit: "L" });
  const p = readState("one").products[0];
  execute(owner, "tank", {
    name: "Tank",
    product: p.id,
    capacity: "20000",
    opening: "10000",
  });
  const tank = readState("one").tanks[0];
  execute(owner, "nozzle", { name: "N1", tank: tank.id, meter: "1000" });
  const n = readState("one").nozzles[0];
  assert.throws(
    () => execute(operator, "start", { name: "Morning", operator: "operator" }),
    /supervisor/i,
  );
  execute(manager, "start", { name: "Morning", operator: "operator" });
  const id = readState("one").shifts[0].id;
  assert.throws(
    () =>
      execute(other, "reading", {
        shift: id,
        nozzle: n.id,
        closing: "1100",
        testing: "0",
        returned: "0",
      }),
    /not found/i,
  );
  assert.throws(
    () => execute(manager, "close", { shift: id }),
    /closing reading/,
  );
  execute(operator, "opening", { shift: id, nozzle: n.id, observed: "1000" });
  execute(operator, "reading", {
    shift: id,
    nozzle: n.id,
    closing: "1100",
    testing: "5",
    returned: "3",
  });
  assert.equal(shiftTotals(readState("one").shifts[0]).sale, 950000);
  assert.equal(bookStock(readState("one"), tank.id), 9903);
  execute(owner, "customer", {
    name: "Fleet A",
    model: "postpaid",
    limit: "10000",
  });
  const customer = readState("one").customers[0].id;
  execute(operator, "handover", {
    shift: id,
    cash: "9000",
    digital: "0",
    credit: "500",
    customer,
  });
  assert.throws(
    () =>
      execute(manager, "review", {
        shift: id,
        operator: "operator",
        checked: "yes",
        cash: "8999",
        digital: "1",
        credit: "500",
      }),
    /channel/,
  );
  execute(manager, "review", {
    shift: id,
    operator: "operator",
    checked: "yes",
    cash: "9000",
    digital: "0",
    credit: "500",
  });
  assert.throws(
    () =>
      execute(operator, "handover", {
        shift: id,
        cash: "9500",
        digital: "0",
        credit: "0",
      }),
    /return/,
  );
  execute(operator, "reading", {
    shift: id,
    nozzle: n.id,
    closing: "1100",
    testing: "5",
    returned: "3",
  });
  assert.equal(readState("one").shifts[0].handovers[0].checked, false);
  execute(manager, "close", { shift: id });
  assert.throws(
    () => execute(owner, "approve", { shift: id }),
    /checked handovers/,
  );
  execute(manager, "review", {
    shift: id,
    operator: "operator",
    checked: "yes",
    cash: "9000",
    digital: "0",
    credit: "500",
  });
  assert.throws(() => execute(manager, "approve", { shift: id }), /owner/i);
  execute(owner, "approve", { shift: id });
  assert.equal(readState("one").shifts[0].status, "approved");
  assert.equal(readState("one").nozzles[0].meter, 1100);
  assert.throws(
    () =>
      execute(operator, "reading", {
        shift: id,
        nozzle: n.id,
        closing: "1101",
        testing: "0",
        returned: "0",
      }),
    /locked/,
  );
  execute(manager, "start", { name: "Evening", operator: "operator" });
  const sh = readState("one").shifts[1];
  assert.equal(sh.lines[0].opening, 1100);
  execute(operator, "opening", {
    shift: sh.id,
    nozzle: n.id,
    observed: "1100",
  });
  execute(operator, "reading", {
    shift: sh.id,
    nozzle: n.id,
    closing: "1110",
    testing: "0",
    returned: "0",
  });
  execute(operator, "handover", {
    shift: sh.id,
    cash: "900",
    digital: "0",
    credit: "0",
  });
  execute(manager, "review", {
    shift: sh.id,
    operator: "operator",
    checked: "yes",
    cash: "900",
    digital: "0",
    credit: "0",
  });
  execute(manager, "close", { shift: sh.id });
  assert.throws(
    () => execute(owner, "approve", { shift: sh.id }),
    /acknowledge/,
  );
  execute(owner, "approve", {
    shift: sh.id,
    acknowledge: "yes",
    note: "Cash count difference to investigate.",
  });
  assert.equal(shiftTotals(readState("one").shifts[1]).difference, -10000);
  assert.equal(readState("two").shifts.length, 0);
});
test("invalid inputs roll back and opposite employee differences survive", () => {
  assert.throws(() => numberInput(""), /number/);
  assert.throws(() => numberInput("NaN"), /number/);
  assert.throws(() => numberInput("-1"), /number/);
  assert.throws(() => numberInput("1.001", 2), /number/);
  const before = JSON.stringify(readState("one"));
  const events = (
    db.prepare("SELECT COUNT(*) n FROM audit").get() as { n: number }
  ).n;
  assert.throws(() =>
    execute(owner, "tank", {
      name: "Bad",
      product: "foreign",
      capacity: 100,
      opening: 50,
    }),
  );
  assert.equal(JSON.stringify(readState("one")), before);
  assert.equal(
    (db.prepare("SELECT COUNT(*) n FROM audit").get() as { n: number }).n,
    events,
  );
  const l = {
    nozzle: "1",
    operator: "a",
    opening: 0,
    closing: 1,
    testing: 0,
    returned: 0,
    price: 100,
    unit: "L" as const,
  };
  const t = shiftTotals({
    id: "x",
    name: "X",
    status: "closed",
    startedAt: "",
    endedAt: null,
    approvedAt: null,
    approvedBy: null,
    note: "",
    lines: [l, { ...l, nozzle: "2", operator: "b" }],
    handovers: [
      {
        operator: "a",
        cash: 9000,
        digital: 0,
        credit: 0,
        customer: "",
        checked: true,
      },
      {
        operator: "b",
        cash: 11000,
        digital: 0,
        credit: 0,
        customer: "",
        checked: true,
      },
    ],
  });
  assert.equal(t.difference, 0);
  assert.deepEqual(
    t.rows.map((r) => r.difference),
    [-1000, 1000],
  );
});
test("same mutation request is accepted once", () => {
  const n = readState("one").products.length;
  execute(owner, "product", {
    name: "Premium",
    price: "110",
    unit: "L",
    request: "unique-request",
  });
  execute(owner, "product", {
    name: "Premium",
    price: "110",
    unit: "L",
    request: "unique-request",
  });
  assert.equal(readState("one").products.length, n + 1);
});
test.after(() => {
  db.close();
  rmSync(directory, { recursive: true, force: true });
});

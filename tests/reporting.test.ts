import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyState,
  scopeState,
  localDate,
  type State,
  type StationReading,
  type Customer,
  type CreditEvent,
} from "../src/lib/domain";
import {
  resolvePeriod,
  previousPeriod,
  validBusinessDate,
  inPeriod,
  salesSummary,
  salesBuckets,
  customerAging,
  stockCover,
  availableDigitalReceipts,
} from "../src/lib/reporting";
import {
  accountingIndex,
  filterPostings,
  postingReference,
} from "../src/lib/accounting";

function reading(extra: Partial<StationReading> = {}): StationReading {
  return {
    id: "r1",
    outlet: "main",
    nozzle: "n1",
    product: "p1",
    tank: "t1",
    productName: "Petrol",
    nozzleName: "P1",
    unit: "L",
    opening: 100,
    closing: 110,
    testing: 0,
    returned: 0,
    ownUse: 0,
    sampling: 0,
    price: 100,
    quantity: 10,
    outflow: 10,
    sale: 100000,
    cash: 50000,
    digital: 30000,
    credit: 20000,
    reference: "P1-OCT-05",
    at: "2026-10-05T18:15:00.000Z",
    businessDate: "2026-10-05",
    recordedAt: "2026-10-05T18:15:00.000Z",
    by: "manager",
    revision: 0,
    photos: [],
    collections: [],
    history: [],
    ...extra,
  };
}
const today = "2026-10-06";
const period = (s: State, from = "2026-10-01", to = today) =>
  resolvePeriod(s, { from, to }, "30", today);
const customer: Customer = {
  id: "fleet",
  name: "Fleet",
  model: "postpaid",
  limit: 500000,
  threshold: 0,
  active: true,
  outlets: ["main"],
  discount: { mode: "none", value: 0 },
  dueDays: 14,
};
function event(
  id: string,
  amount: number,
  at: string,
  extra: Partial<CreditEvent> = {},
): CreditEvent {
  return {
    id,
    customer: customer.id,
    kind: amount > 0 ? "sale" : "receipt",
    amount,
    at: `${at}T06:00:00.000Z`,
    reference: id,
    outlet: "main",
    ...extra,
  };
}

test("periods include complete IST business dates, Indian fiscal years and strict leap dates", () => {
  const s = emptyState();
  const p = resolvePeriod(s, {}, "30", today);
  assert.deepEqual([p.from, p.to, p.days], ["2026-09-07", today, 30]);
  assert.ok(inPeriod("2026-09-07", p));
  assert.ok(inPeriod(today, p));
  assert.ok(!inPeriod("2026-09-06", p));
  assert.deepEqual(
    [previousPeriod(p).from, previousPeriod(p).to],
    ["2026-08-08", "2026-09-06"],
  );
  assert.equal(
    resolvePeriod(s, { period: "fy" }, "30", "2026-03-31").from,
    "2025-04-01",
  );
  assert.equal(
    resolvePeriod(s, { period: "fy" }, "30", "2026-04-01").from,
    "2026-04-01",
  );
  assert.equal(localDate("2026-10-05T20:30:00.000Z"), today);
  assert.ok(validBusinessDate("2024-02-29"));
  for (const invalid of ["2026-02-29", "2026-04-31", "2026-2-01", "bad"]) {
    assert.ok(!validBusinessDate(invalid));
    const bad = period(s, invalid);
    assert.ok(bad.error);
    assert.equal(bad.days, 0);
    assert.deepEqual(salesBuckets(salesSummary(s, bad), bad), []);
    assert.doesNotThrow(() => previousPeriod(bad));
  }
  assert.ok(period(s, "2026-10-07", today).error);
  s.readings = [reading({ businessDate: "2023-10-06" })];
  assert.equal(
    resolvePeriod(s, { period: "all" }, "30", today).from,
    "2023-10-06",
  );
  const staffing = resolvePeriod(s, { period: "all" }, "all", today, [
    "2026-09-01",
    "2026-10-10",
  ]);
  assert.deepEqual([staffing.from, staffing.to], ["2026-09-01", "2026-10-10"]);
  assert.ok(
    inPeriod("2026-10-10", staffing),
    "Scheduled shifts must remain visible in All history",
  );
});

test("sales aggregate pump-specific records, conserve payment paise, group fuels and keep kg separate", () => {
  const s = emptyState();
  s.outlets.push({ id: "second", name: "Second" });
  s.readings = [
    reading(),
    reading({
      id: "r2",
      outlet: "second",
      productName: "petrol",
      quantity: 2.125,
      sale: 21250,
      cash: 1250,
      digital: 10000,
      credit: 10000,
    }),
    reading({
      id: "cng",
      outlet: "second",
      productName: "CNG",
      unit: "kg",
      quantity: 4.5,
      sale: 36000,
      cash: 6000,
      digital: 30000,
      credit: 0,
    }),
    reading({ id: "old", businessDate: "2026-09-30" }),
  ];
  s.creditEvents.push(
    event("linked-sale", 20000, "2026-10-05", { reading: "r1" }),
  );
  const a = salesSummary(s, period(s));
  assert.equal(a.sale, 157250);
  assert.equal(a.sale, a.cash + a.digital + a.credit);
  assert.equal(a.records, 3);
  assert.equal(a.fuels.length, 2);
  assert.equal(a.fuels.find((f) => f.unit === "L")!.quantity, 12.125);
  assert.equal(a.fuels.find((f) => f.unit === "kg")!.quantity, 4.5);
  assert.equal(
    a.fuels.reduce((n, f) => n + f.sale, 0),
    a.sale,
  );
  const second = a.stations.find((r) => r.outlet === "second")!;
  assert.equal(second.litresMilli, 2125);
  assert.equal(second.kilogramsMilli, 4500);
  assert.equal(salesSummary(scopeState(s, "main"), period(s)).sale, 100000);
  assert.equal(salesSummary(s, period(s, today, today)).sale, 0);
});

test("chart intervals include zero days and conserve all three years at month boundaries", () => {
  const s = emptyState();
  s.readings = [
    reading({ businessDate: "2023-10-06" }),
    reading({ id: "r2", businessDate: "2024-02-29" }),
    reading({ id: "r3", businessDate: "2026-10-05" }),
  ];
  const p = period(s, "2023-10-06", "2026-10-05"),
    a = salesSummary(s, p),
    b = salesBuckets(a, p);
  assert.equal(p.days, 1096);
  assert.equal(b.length, 37);
  assert.deepEqual([b[0].from, b[0].to], ["2023-10-06", "2023-10-31"]);
  assert.deepEqual(
    [b.at(-1)!.from, b.at(-1)!.to],
    ["2026-10-01", "2026-10-05"],
  );
  assert.equal(
    b.reduce((n, r) => n + r.sale, 0),
    a.sale,
  );
  const daily = salesBuckets(salesSummary(s, period(s)), period(s));
  assert.equal(daily.length, 6);
  assert.equal(daily.at(-1)!.sale, 0);
  const weeklyPeriod = period(s, "2026-08-01", today);
  const weekly = salesBuckets(salesSummary(s, weeklyPeriod), weeklyPeriod);
  assert.equal(weekly.length, Math.ceil(weeklyPeriod.days / 7));
  assert.equal(weekly.at(-1)!.to, today);
  assert.equal(
    weekly.reduce((n, r) => n + r.sale, 0),
    100000,
  );
});

test("legacy discounts are allocated without inflating fuel totals and legacy timestamps use IST", () => {
  const s = emptyState();
  s.products = [
    { id: "p1", name: "Petrol", price: 100, unit: "L", outlet: "main" },
    { id: "p2", name: "Diesel", price: 90, unit: "L", outlet: "main" },
  ];
  s.nozzles = [
    {
      id: "n1",
      name: "P1",
      tank: "t1",
      product: "p1",
      meter: 0,
      outlet: "main",
    },
    {
      id: "n2",
      name: "D1",
      tank: "t2",
      product: "p2",
      meter: 0,
      outlet: "main",
    },
  ];
  s.shifts = [
    {
      id: "legacy",
      name: "Legacy",
      startedAt: "2026-10-05T20:30:00.000Z",
      endedAt: null,
      approvedAt: null,
      approvedBy: null,
      note: "",
      status: "open",
      outlet: "main",
      handovers: [],
      lines: [
        {
          nozzle: "n1",
          operator: "op",
          opening: 0,
          closing: 10,
          testing: 0,
          returned: 0,
          price: 100,
          unit: "L",
        },
        {
          nozzle: "n2",
          operator: "op",
          opening: 0,
          closing: 10,
          testing: 0,
          returned: 0,
          price: 90,
          unit: "L",
        },
      ],
      collections: [
        {
          id: "cash",
          shift: "legacy",
          operator: "op",
          channel: "cash",
          amount: 189999,
          discount: 1,
          reference: "cash",
          at: "2026-10-05T20:30:00.000Z",
        },
      ],
    },
  ];
  const a = salesSummary(s, period(s, today, today));
  assert.equal(a.sale, 189999);
  assert.equal(a.cash, 189999);
  assert.equal(
    a.fuels.reduce((n, f) => n + f.sale, 0),
    a.sale,
  );
  assert.equal(salesSummary(s, period(s, "2026-10-05", "2026-10-05")).sale, 0);
});

test("estimated FIFO aging consumes partial receipts and restores original due dates on reversals", () => {
  const s = emptyState();
  s.creditEvents = [
    event("old", 10000, "2026-09-01"),
    event("new", 5000, "2026-10-01"),
    event("paid", -7000, "2026-10-02"),
  ];
  assert.deepEqual(customerAging(s, customer, today), {
    outstanding: 8000,
    overdue: 3000,
    oldestDue: "2026-09-15",
  });
  s.creditEvents.push(
    event("undo-payment", 7000, "2026-10-03", {
      kind: "reversal",
      reverses: "paid",
    }),
  );
  assert.deepEqual(customerAging(s, customer, today), {
    outstanding: 15000,
    overdue: 10000,
    oldestDue: "2026-09-15",
  });
  s.creditEvents.push(
    event("undo-old-sale", -10000, "2026-10-04", {
      kind: "reversal",
      reverses: "old",
    }),
  );
  assert.deepEqual(customerAging(s, customer, today), {
    outstanding: 5000,
    overdue: 0,
    oldestDue: "",
  });
  s.creditEvents.push(
    event("restore-old-sale", 10000, "2026-10-05", {
      kind: "reversal",
      reverses: "undo-old-sale",
    }),
  );
  assert.equal(customerAging(s, customer, today).overdue, 10000);
  assert.equal(
    customerAging(s, { ...customer, model: "prepaid" }, today).outstanding,
    0,
  );
  const advance = emptyState();
  advance.creditEvents = [
    event("advance", -20000, "2026-08-01"),
    event("sale", 10000, "2026-09-01"),
  ];
  assert.deepEqual(customerAging(advance, customer, today), {
    outstanding: 0,
    overdue: 0,
    oldestDue: "",
  });
});

test("stock cover uses physical outflow over seven completed days, never current-day extrapolation", () => {
  const s = emptyState();
  s.readings = [
    reading({ businessDate: "2026-09-29", quantity: 8, outflow: 10 }),
    reading({ id: "r2", businessDate: "2026-10-05", quantity: 5, outflow: 11 }),
    reading({ id: "today", businessDate: today, outflow: 10000 }),
    reading({ id: "old", businessDate: "2026-09-28", outflow: 10000 }),
    reading({ id: "other-tank", tank: "t2", outflow: 10000 }),
  ];
  assert.equal(stockCover(s, "t1", today), 3);
  assert.equal(stockCover(emptyState(), "t1", today), 0);
});

test("digital receipts exclude voids and already-claimed settlement receipts across all dates", () => {
  const s = emptyState();
  const collection = (id: string, extra = {}) => ({
    id,
    shift: "r1",
    operator: "op",
    channel: "digital" as const,
    amount: 30000,
    reference: id,
    at: "2026-10-05T18:15:00.000Z",
    ...extra,
  });
  s.readings = [
    reading({
      collections: [
        collection("available"),
        collection("claimed"),
        collection("void", { voided: true }),
        collection("cash", { channel: "cash" }),
      ],
    }),
  ];
  s.settlements = [
    {
      id: "bank",
      reference: "bank",
      gross: 30000,
      fee: 0,
      refund: 0,
      net: 30000,
      at: "2026-10-06T06:00:00.000Z",
      outlet: "main",
      collectionIds: ["claimed"],
      status: "matched",
    },
  ];
  assert.deepEqual(
    availableDigitalReceipts(s).map((c) => c.id),
    ["available"],
  );
});

test("accounting filters resolve human references, use IST dates and retain approval gates", () => {
  const s = emptyState();
  s.readings = [reading()];
  s.accounting = [
    {
      id: "voucher",
      source: "reading:r1:0",
      kind: "station-sales",
      amount: 80000,
      outlet: "main",
      status: "queued",
      at: "2026-10-05T20:30:00.000Z",
      error: "",
    },
    {
      id: "blocked",
      source: "shift:pending:0",
      kind: "station-sales",
      amount: 10000,
      outlet: "main",
      status: "queued",
      at: "2026-10-05T20:30:00.000Z",
      error: "",
    },
  ];
  const index = accountingIndex(s);
  assert.equal(postingReference(s, s.accounting[0], index).label, "P1-OCT-05");
  assert.deepEqual(
    filterPostings(
      s,
      s.accounting,
      { from: today, to: today, status: "queued", q: "p1-oct" },
      index,
    ).map((j) => j.id),
    ["voucher"],
  );
  assert.deepEqual(
    filterPostings(s, s.accounting, { status: "blocked" }, index).map(
      (j) => j.id,
    ),
    ["blocked"],
  );
  assert.equal(
    filterPostings(s, s.accounting, { to: "2026-10-05" }, index).length,
    0,
  );
});

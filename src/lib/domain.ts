export type Role =
  "owner" | "supervisor" | "operator" | "accountant" | "fleet" | "customer";
export type Actor = {
  id: string;
  tenant: string;
  name: string;
  role: Role;
  outlet?: string;
  outlets?: string[];
  customerId?: string;
  active?: boolean;
};
export type Outlet = {
  id: string;
  name: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  omc?: string;
  gstin?: string;
  phone?: string;
  active?: boolean;
  archivedAt?: string;
  archiveReason?: string;
  revision?: number;
};
export type Product = {
  id: string;
  name: string;
  price: number;
  unit: "L" | "kg";
  outlet?: string;
  prices?: { price: number; at: string }[];
};
export type Tank = {
  id: string;
  name: string;
  product: string;
  capacity: number;
  opening: number;
  measured: number | null;
  measuredAt: string | null;
  outlet?: string;
  reserve?: number;
  calibration?: { height: number; volume: number }[];
};
export type Nozzle = {
  id: string;
  name: string;
  product: string;
  tank: string;
  meter: number;
  outlet?: string;
};
export type Line = {
  nozzle: string;
  operator: string;
  opening: number;
  closing: number | null;
  testing: number;
  returned: number;
  price: number;
  unit: "L" | "kg";
  photos?: string[];
  observed?: number;
  ownUse?: number;
  sampling?: number;
  resetBefore?: number;
  resetAfter?: number;
  corrections?: {
    at: string;
    by: string;
    before: number | null;
    after: number;
    reason: string;
  }[];
};
export type Handover = {
  operator: string;
  cash: number;
  digital: number;
  credit: number;
  customer: string;
  checked: boolean;
  checkedBy?: string;
  checkedAt?: string;
  note?: string;
  revision?: number;
};
export type Collection = {
  method?: "upi" | "card";
  id: string;
  shift: string;
  operator: string;
  channel: "cash" | "digital" | "credit";
  amount: number;
  customer?: string;
  reference: string;
  at: string;
  voided?: boolean;
  reason?: string;
  discount?: number;
};
export type Issue = {
  id: string;
  area: string;
  description: string;
  assignee: string;
  resolved: boolean;
  resolution: string;
  by: string;
  at: string;
};
export type Shift = {
  id: string;
  name: string;
  startedAt: string;
  endedAt: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  note: string;
  status: "open" | "closed" | "approved";
  lines: Line[];
  handovers: Handover[];
  outlet?: string;
  businessDate?: string;
  revision?: number;
  collections?: Collection[];
  issues?: Issue[];
  history?: { at: string; by: string; reason: string; snapshot: string }[];
  report?: string;
  legacy?: boolean;
};
export type Receipt = {
  id: string;
  tank: string;
  quantity: number;
  at: string;
  reference: string;
  outlet?: string;
  invoiceQuantity?: number;
  supplier?: string;
};
export type Measurement = {
  id: string;
  tank: string;
  at: string;
  volume: number;
  book: number;
  source: string;
  by: string;
  outlet: string;
};
export type Customer = {
  id: string;
  name: string;
  model: "prepaid" | "postpaid";
  limit: number;
  threshold: number;
  active: boolean;
  outlets: string[];
  discount: { mode: "none" | "percent" | "flat" | "unit"; value: number };
  dueDays: number;
};
export type CreditEvent = {
  id: string;
  customer: string;
  kind: "sale" | "receipt" | "refund" | "adjustment" | "reversal";
  amount: number;
  at: string;
  reference: string;
  outlet: string;
  dueAt?: string;
  shift?: string;
  reading?: string;
  meterNozzle?: string;
  operator?: string;
  vehicle?: string;
  driver?: string;
  quantity?: number;
  product?: string;
  gross?: number;
  discount?: number;
  reverses?: string;
};
export type Vehicle = {
  id: string;
  customer: string;
  registration: string;
  active: boolean;
  fuel: string;
  transactionLimit?: number;
  dailyLimit?: number;
};
export type Driver = {
  id: string;
  customer: string;
  name: string;
  active: boolean;
};
export type Credential = {
  id: string;
  customer: string;
  vehicle: string;
  driver: string;
  token: string;
  active: boolean;
  expires: string;
};
export type Reservation = {
  id: string;
  customer: string;
  credential: string;
  amount: number;
  status: "reserved" | "committed" | "cancelled";
  expires: string;
  at: string;
  outlet: string;
  shift: string;
  operator: string;
  event?: string;
  product: string;
  nozzle?: string;
  price?: number;
};
export type Member = {
  id: string;
  name: string;
  phone: string;
  token: string;
  active: boolean;
  referral: string;
  referredBy?: string;
};
export type RewardEvent = {
  id: string;
  member: string;
  kind: "earn" | "redeem" | "expire" | "reverse" | "adjust";
  expiresAt?: string;
  points: number;
  at: string;
  reference: string;
  outlet: string;
  amount: number;
  savings: number;
  fulfilled: boolean;
  reverses?: string;
  quantity?: number;
};
export type Loyalty = {
  enabled: boolean;
  pointsPerRupee: number;
  redemptionPaise: number;
  minimum: number;
  expiryDays: number;
  goldSpend: number;
  goldVisits: number;
  referralPoints: number;
};
export type Expense = {
  id: string;
  name: string;
  category: string;
  amount: number;
  at: string;
  outlet: string;
  voided?: boolean;
  reason?: string;
};
export type Settlement = {
  id: string;
  reference: string;
  gross: number;
  fee: number;
  refund: number;
  net: number;
  at: string;
  outlet: string;
  collectionIds: string[];
  status: "unmatched" | "matched";
};
export type AccountingJob = {
  id: string;
  source: string;
  kind: string;
  amount: number;
  outlet: string;
  status: "queued" | "exported" | "failed";
  at: string;
  error: string;
  batch?: string;
  cash?: number;
  digital?: number;
  difference?: number;
};
export type Bowser = {
  id: string;
  name: string;
  product: string;
  capacity: number;
  outlet: string;
};
export type Transfer = {
  id: string;
  tank: string;
  bowser: string;
  quantity: number;
  at: string;
  outlet: string;
};
export type DeliveryOrder = {
  id: string;
  customer: string;
  bowser: string;
  quantity: number;
  price: number;
  status: "scheduled" | "delivered" | "cancelled";
  address: string;
  driver: string;
  at: string;
  deliveredAt?: string;
  proof?: string;
  outlet: string;
  event?: string;
};
export type Alert = {
  seenBy?: string[];
  reading?: string;
  ownerOnly?: boolean;
  id: string;
  text: string;
  at: string;
  outlet: string;
  read: boolean;
};
export type EmployeeShift = {
  id: string;
  outlet: string;
  name: string;
  employees: string[];
  startsAt: string;
  endsAt: string;
  status: "scheduled" | "active" | "completed" | "cancelled";
  completedAt?: string;
  note: string;
  revision: number;
  by: string;
  history: { at: string; by: string; reason: string; snapshot: string }[];
};
export type StationReading = {
  approval?: {
    status: "pending" | "approved";
    at?: string;
    by?: string;
    note?: string;
  };
  upi?: number;
  card?: number;
  batch?: string;
  paymentAllocation?: "proportional";
  id: string;
  outlet: string;
  nozzle: string;
  product: string;
  tank: string;
  productName: string;
  nozzleName: string;
  unit: "L" | "kg";
  opening: number;
  closing: number;
  testing: number;
  returned: number;
  ownUse: number;
  sampling: number;
  resetBefore?: number;
  resetAfter?: number;
  price: number;
  quantity: number;
  outflow: number;
  sale: number;
  cash: number;
  digital: number;
  credit: number;
  fleetCredit?: number;
  fleetDiscount?: number;
  fleetEvents?: string[];
  customer?: string;
  reference: string;
  at: string;
  businessDate: string;
  recordedAt: string;
  by: string;
  revision: number;
  photos: string[];
  collections: Collection[];
  accountEvent?: string;
  history: { at: string; by: string; reason: string; snapshot: string }[];
};
export type State = {
  name: string;
  outlet: string;
  products: Product[];
  tanks: Tank[];
  nozzles: Nozzle[];
  shifts: Shift[];
  employeeShifts: EmployeeShift[];
  readings: StationReading[];
  receipts: Receipt[];
  outlets: Outlet[];
  measurements: Measurement[];
  customers: Customer[];
  creditEvents: CreditEvent[];
  vehicles: Vehicle[];
  drivers: Driver[];
  credentials: Credential[];
  reservations: Reservation[];
  members: Member[];
  rewards: RewardEvent[];
  loyalty: Loyalty;
  expenses: Expense[];
  settlements: Settlement[];
  accounting: AccountingJob[];
  bowsers: Bowser[];
  transfers: Transfer[];
  orders: DeliveryOrder[];
  alerts: Alert[];
  schemaVersion: number;
};
export const emptyState = (): State => ({
  name: "My organization",
  outlet: "My station",
  products: [],
  tanks: [],
  nozzles: [],
  shifts: [],
  employeeShifts: [],
  readings: [],
  receipts: [],
  outlets: [{ id: "main", name: "My station" }],
  measurements: [],
  customers: [],
  creditEvents: [],
  vehicles: [],
  drivers: [],
  credentials: [],
  reservations: [],
  members: [],
  rewards: [],
  loyalty: {
    enabled: false,
    pointsPerRupee: 1,
    redemptionPaise: 10,
    minimum: 100,
    expiryDays: 365,
    goldSpend: 500000,
    goldVisits: 20,
    referralPoints: 100,
  },
  expenses: [],
  settlements: [],
  accounting: [],
  bowsers: [],
  transfers: [],
  orders: [],
  alerts: [],
  schemaVersion: 3,
});
export function normalize(raw: Partial<State>): State {
  const state = { ...emptyState(), ...raw };
  state.schemaVersion = 3;
  if (!raw.outlets) state.outlets = [{ id: "main", name: state.outlet }];
  for (const key of [
    "products",
    "tanks",
    "nozzles",
    "shifts",
    "receipts",
  ] as const)
    for (const item of state[key]) item.outlet ??= "main";
  for (const sh of state.shifts) {
    sh.revision ??= 0;
    sh.issues ??= [];
    sh.history ??= [];
    sh.legacy ??= sh.collections === undefined;
    sh.businessDate ??= sh.startedAt.slice(0, 10);
  }
  return state;
}
export function numberInput(value: unknown, scale = 3): number {
  const text = String(value ?? "").trim();
  if (
    !(scale === 0 ? /^\d+$/ : new RegExp(`^\\d+(?:\\.\\d{1,${scale}})?$`)).test(
      text,
    )
  )
    throw new Error(
      `Enter a non-negative number with at most ${scale} decimals.`,
    );
  const result = Number(text);
  if (
    !Number.isSafeInteger(Math.round(result * 10 ** scale)) ||
    result > 100000000
  )
    throw new Error("Amount is too large.");
  return result;
}
export const money = (n: number) => Math.round((n + Number.EPSILON) * 100);
export const milli = (n: number) => Math.round(n * 1000);
export function valueFor(q: number, price: number) {
  const result = (BigInt(milli(q)) * BigInt(money(price)) + 500n) / 1000n;
  const value = Number(result);
  if (!Number.isSafeInteger(value))
    throw new Error("Calculated amount exceeds supported precision.");
  return value;
}
export function lineTotal(l: Line) {
  if (l.closing === null) return null;
  const throughput =
    l.resetBefore !== undefined && l.resetAfter !== undefined
      ? milli(l.resetBefore) -
        milli(l.opening) +
        milli(l.closing) -
        milli(l.resetAfter)
      : milli(l.closing) - milli(l.opening);
  const quantity =
    (throughput -
      milli(l.testing) -
      milli(l.ownUse ?? 0) -
      milli(l.sampling ?? 0)) /
    1000;
  return {
    quantity,
    outflow: (throughput - milli(l.returned)) / 1000,
    value: valueFor(quantity, l.price),
  };
}
export function shiftTotals(shift: Shift) {
  const complete = shift.lines.every((l) => l.closing !== null);
  const source = shift.collections?.filter((c) => !c.voided);
  const sum = (channel: string) =>
    source
      ?.filter((c) => c.channel === channel)
      .reduce((s, c) => s + c.amount, 0) ??
    shift.handovers.reduce(
      (s, h) => s + h[channel as "cash" | "digital" | "credit"],
      0,
    );
  const sale =
    shift.lines.reduce((s, l) => s + (lineTotal(l)?.value ?? 0), 0) -
    (source ?? []).reduce((sum, c) => sum + (c.discount ?? 0), 0);
  const collections = sum("cash") + sum("digital"),
    credit = sum("credit");
  const rows = [...new Set(shift.lines.map((l) => l.operator))].map(
    (operator) => {
      const lines = shift.lines.filter((l) => l.operator === operator);
      const handover = shift.handovers.find((h) => h.operator === operator);
      const expected =
        lines.reduce((s, l) => s + (lineTotal(l)?.value ?? 0), 0) -
        (source ?? [])
          .filter((c) => c.operator === operator)
          .reduce((sum, c) => sum + (c.discount ?? 0), 0);
      const amounts = { cash: 0, digital: 0, credit: 0 };
      if (source)
        for (const c of source.filter((c) => c.operator === operator))
          amounts[c.channel] += c.amount;
      else if (handover)
        Object.assign(amounts, {
          cash: handover.cash,
          digital: handover.digital,
          credit: handover.credit,
        });
      return {
        operator,
        expected,
        handover,
        amounts,
        ready: lines.every((l) => l.closing !== null) && !!handover,
        difference: handover
          ? amounts.cash + amounts.digital + amounts.credit - expected
          : null,
      };
    },
  );
  return {
    complete,
    sale,
    collections,
    credit,
    rows,
    difference:
      complete && rows.every((r) => r.ready)
        ? collections + credit - sale
        : null,
  };
}
export function bookStock(s: State, id: string) {
  const tank = s.tanks.find((t) => t.id === id);
  if (!tank) throw new Error("Tank not found.");
  return (
    (milli(tank.opening) +
      s.receipts
        .filter((r) => r.tank === id)
        .reduce((sum, r) => sum + milli(r.quantity), 0) -
      s.shifts
        .flatMap((sh) => sh.lines)
        .filter((l) => s.nozzles.find((n) => n.id === l.nozzle)?.tank === id)
        .reduce((sum, l) => sum + milli(lineTotal(l)?.outflow ?? 0), 0) -
      s.transfers
        .filter((t) => t.tank === id)
        .reduce((sum, t) => sum + milli(t.quantity), 0) -
      s.readings
        .filter((r) => r.tank === id)
        .reduce((sum, r) => sum + milli(r.outflow), 0)) /
    1000
  );
}
export function accountBalance(s: State, c: Customer) {
  const events = s.creditEvents.filter((e) => e.customer === c.id);
  const debt = events.reduce((sum, e) => sum + e.amount, 0);
  const reserved = s.reservations
    .filter(
      (r) =>
        r.customer === c.id &&
        r.status === "reserved" &&
        Date.parse(r.expires) > Date.now(),
    )
    .reduce((sum, r) => sum + r.amount, 0);
  return {
    debt: c.model === "postpaid" ? debt : 0,
    balance: c.model === "prepaid" ? -debt : 0,
    available: (c.model === "prepaid" ? -debt : c.limit - debt) - reserved,
    reserved,
  };
}
export function netPrice(gross: number, q: number, c: Customer) {
  const d = c.discount;
  const discount =
    d.mode === "percent"
      ? Math.round((gross * d.value) / 100)
      : d.mode === "flat"
        ? money(d.value)
        : d.mode === "unit"
          ? valueFor(q, d.value)
          : 0;
  return {
    gross,
    discount: Math.min(gross, discount),
    net: Math.max(0, gross - discount),
  };
}
export function pointsBalance(s: State, id: string) {
  return s.rewards
    .filter((e) => e.member === id)
    .reduce((sum, e) => sum + e.points, 0);
}
export function bowserStock(s: State, id: string) {
  return (
    (s.transfers
      .filter((t) => t.bowser === id)
      .reduce((sum, t) => sum + milli(t.quantity), 0) -
      s.orders
        .filter((o) => o.bowser === id && o.status === "delivered")
        .reduce((sum, o) => sum + milli(o.quantity), 0)) /
    1000
  );
}
export function scopeState(s: State, outlet: string): State {
  if (outlet === "all") return s;
  return {
    ...s,
    outlet: s.outlets.find((o) => o.id === outlet)?.name ?? s.outlet,
    products: s.products.filter((x) => x.outlet === outlet),
    tanks: s.tanks.filter((x) => x.outlet === outlet),
    nozzles: s.nozzles.filter((x) => x.outlet === outlet),
    shifts: s.shifts.filter((x) => x.outlet === outlet),
    employeeShifts: s.employeeShifts.filter((x) => x.outlet === outlet),
    readings: s.readings.filter((x) => x.outlet === outlet),
    receipts: s.receipts.filter((x) => x.outlet === outlet),
    measurements: s.measurements.filter((x) => x.outlet === outlet),
    expenses: s.expenses.filter((x) => x.outlet === outlet),
    settlements: s.settlements.filter((x) => x.outlet === outlet),
    bowsers: s.bowsers.filter((x) => x.outlet === outlet),
    transfers: s.transfers.filter((x) => x.outlet === outlet),
    orders: s.orders.filter((x) => x.outlet === outlet),
    alerts: s.alerts.filter((x) => x.outlet === outlet),
  };
}
const rupeeFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});
const quantityFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 3,
});
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const timestampFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});
export const rupees = (p: number) => rupeeFormatter.format(p / 100);
const compactMoneyFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});
export const compactRupees = (p: number) =>
  Math.abs(p) >= 1000000000
    ? `₹${compactMoneyFormatter.format(p / 1000000000)} Cr`
    : Math.abs(p) >= 10000000
      ? `₹${compactMoneyFormatter.format(p / 10000000)} Lakh`
      : rupees(p);
export const quantity = (n: number) => quantityFormatter.format(n);
export const localDate = (at = new Date().toISOString()) =>
  dateFormatter.format(new Date(at));
// Node and Safari use different AM/PM casing for en-IN. Keep rendered labels
// identical across server rendering and browser hydration.
export const normalizeDateLabel = (label: string) =>
  label
    .replace(/\b([ap])m\b/gi, (_, period: string) => `${period.toLowerCase()}m`)
    .replace(/\bSept\b/g, "Sep");
export const dateTime = (at: string) =>
  normalizeDateLabel(timestampFormatter.format(new Date(at)));

export function ownShift(shift: Shift, actor: Actor): Shift {
  return actor.role !== "operator"
    ? shift
    : {
        ...shift,
        lines: shift.lines.filter((l) => l.operator === actor.id),
        handovers: shift.handovers.filter((h) => h.operator === actor.id),
        collections: shift.collections?.filter((c) => c.operator === actor.id),
      };
}

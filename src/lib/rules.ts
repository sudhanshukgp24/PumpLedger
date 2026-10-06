import { rewardLots } from "./reward-lots";
import { randomUUID } from "node:crypto";
import {
  accountBalance,
  netPrice,
  money,
  numberInput,
  pointsBalance,
  valueFor,
  type Actor,
  type State,
  type Shift,
  type Customer,
} from "./domain";
export const id = () => randomUUID();
export const now = () => new Date().toISOString();
export const text = (v: unknown, max = 100) => {
  const s = String(v ?? "").trim();
  if (!s || s.length > max)
    throw new Error(`Enter text between 1 and ${max} characters.`);
  return s;
};
export const amount = (v: unknown) => money(numberInput(v, 2));
export function allow(a: Actor, roles: Actor["role"][]) {
  if (!roles.includes(a.role))
    throw new Error(`${roles.join(" / ")} access required.`);
}
export const management = (a: Actor) => allow(a, ["owner", "supervisor"]);
export const finance = (a: Actor) =>
  allow(a, ["owner", "supervisor", "accountant"]);
export const owner = (a: Actor) => allow(a, ["owner"]);
export function outlet(a: Actor, s: State) {
  const o = a.outlet ?? "main";
  if (o === "all")
    throw new Error("Select a specific outlet before recording changes.");
  if (!s.outlets.some((x) => x.id === o)) throw new Error("Outlet not found.");
  if (s.outlets.find((x) => x.id === o)?.active === false)
    throw new Error(
      "This station is archived. Restore it before recording new activity.",
    );
  return o;
}
export function scoped<T extends { id: string; outlet?: string }>(
  rows: T[],
  key: unknown,
  a: Actor,
): T {
  const row = rows.find(
    (x) => x.id === key && x.outlet === (a.outlet ?? "main"),
  );
  if (!row) throw new Error("Record not found in this outlet.");
  return row;
}
export function getShift(s: State, key: unknown, a: Actor) {
  const sh = scoped(s.shifts, key, a);
  if (a.role === "operator" && !sh.lines.some((l) => l.operator === a.id))
    throw new Error("Shift not assigned to you.");
  return sh;
}
export function editable(sh: Shift, input: Record<string, unknown>) {
  if (sh.status === "approved")
    throw new Error(
      "Approved shift is locked. Reopen it with an owner reason.",
    );
  if (input.revision !== undefined && Number(input.revision) !== sh.revision)
    throw new Error(
      "This shift changed in another session. Refresh before saving.",
    );
}
export function changed(sh: Shift) {
  sh.revision = (sh.revision ?? 0) + 1;
  sh.report = undefined;
  for (const h of sh.handovers) h.checked = false;
}
export function getCustomer(s: State, key: unknown, a: Actor) {
  const c = s.customers.find((x) => x.id === key);
  if (
    !c ||
    !c.outlets.includes(a.outlet ?? "main") ||
    (a.role === "fleet" && a.customerId !== c.id)
  )
    throw new Error("Customer account not available.");
  return c;
}
export function postAccount(
  s: State,
  a: Actor,
  c: Customer,
  input: {
    amount: number;
    kind: "sale" | "receipt" | "reversal" | "refund" | "adjustment";
    reference: string;
    at?: string;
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
  },
  enforce = true,
) {
  if (!c.active && input.kind === "sale")
    throw new Error("Customer account is inactive.");
  if (
    enforce &&
    input.amount > 0 &&
    accountBalance(s, c).available < input.amount
  )
    throw new Error("Insufficient account balance or credit limit.");
  const event = {
    id: id(),
    customer: c.id,
    at: now(),
    outlet: a.outlet ?? "main",
    ...input,
    dueAt:
      input.amount > 0
        ? new Date(
            Date.parse(input.at ?? now()) + c.dueDays * 86400000,
          ).toISOString()
        : undefined,
  };
  s.creditEvents.push(event);
  s.accounting.push({
    id: id(),
    source: event.id,
    kind: input.kind,
    amount: input.amount,
    outlet: event.outlet,
    status: "queued",
    at: event.at,
    error: "",
  });
  return event;
}
export function expireRewards(s: State) {
  for (const member of s.members) {
    for (const lot of rewardLots(s, member.id)) {
      const expiry = lot.event.expiresAt
        ? Date.parse(lot.event.expiresAt)
        : Date.parse(lot.event.at) + s.loyalty.expiryDays * 86400000;
      if (expiry > Date.now() || lot.remaining <= 0) continue;
      const points = Math.min(
        lot.remaining,
        Math.max(0, pointsBalance(s, member.id)),
      );
      if (points)
        s.rewards.push({
          id: id(),
          member: member.id,
          kind: "expire",
          points: -points,
          at: now(),
          reference: "Expired unspent reward points",
          outlet: lot.event.outlet,
          amount: 0,
          savings: 0,
          fulfilled: true,
          reverses: lot.event.id,
        });
    }
  }
}
export const safeDate = (value: unknown) => {
  const at = text(value, 40);
  if (!Number.isFinite(Date.parse(at)))
    throw new Error("Enter a valid date and time.");
  if (Date.parse(at) > Date.now() + 60000)
    throw new Error("Future observations are not accepted.");
  return new Date(at).toISOString();
};
export { accountBalance, netPrice, pointsBalance, valueFor, numberInput };

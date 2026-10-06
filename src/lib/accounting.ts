import { localDate, type AccountingJob, type State } from "./domain";
export const xml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
export function accountingIndex(s: State) {
  return {
    events: new Map(s.creditEvents.map((e) => [e.id, e])),
    customers: new Map(s.customers.map((c) => [c.id, c])),
    readings: new Map(s.readings.map((r) => [r.id, r])),
    expenses: new Map(s.expenses.map((e) => [e.id, e])),
    shifts: new Map(s.shifts.map((sh) => [sh.id, sh])),
    approvedShifts: new Set(
      s.shifts.filter((sh) => sh.status === "approved").map((sh) => sh.id),
    ),
  };
}
export function postingReference(
  s: State,
  j: AccountingJob,
  index = accountingIndex(s),
) {
  if (j.source.startsWith("reading:")) {
    const r = index.readings.get(j.source.split(":")[1]);
    if (r) return { label: r.reference, href: `/readings/${r.id}` };
  }
  if (j.source.startsWith("shift:")) {
    const sh = index.shifts.get(j.source.split(":")[1]);
    if (sh) return { label: sh.name, href: `/readings/legacy/${sh.id}` };
  }
  const e = index.events.get(j.source),
    expense = index.expenses.get(j.source.replace(/^void:/, ""));
  return {
    label: e?.reference ?? expense?.name ?? j.source,
    href: e ? "/customers" : undefined,
  };
}
export function filterPostings(
  s: State,
  jobs: AccountingJob[],
  q: { from?: string; to?: string; status?: string; kind?: string; q?: string },
  index = accountingIndex(s),
) {
  const needle = q.q?.trim().toLowerCase() ?? "";
  return jobs.filter((j) => {
    const date = localDate(j.at),
      state = eligible(s, j, index) ? j.status : "blocked";
    return (
      (!q.from || date >= q.from) &&
      (!q.to || date <= q.to) &&
      (!q.status || state === q.status) &&
      (!q.kind || j.kind === q.kind) &&
      (!needle ||
        `${j.source} ${j.kind} ${postingReference(s, j, index).label} ${s.outlets.find((o) => o.id === j.outlet)?.name}`
          .toLowerCase()
          .includes(needle))
    );
  });
}
export function eligible(
  s: State,
  j: AccountingJob,
  index?: ReturnType<typeof accountingIndex>,
) {
  if (j.source.startsWith("reading:")) {
    const r = index
      ? index.readings.get(j.source.split(":")[1])
      : s.readings.find((r) => r.id === j.source.split(":")[1]);
    if (r?.approval?.status === "pending") return false;
  }
  if (j.source.startsWith("shift:"))
    if (index) return index.approvedShifts.has(j.source.split(":")[1]);
    else
      return s.shifts.some(
        (sh) => sh.id === j.source.split(":")[1] && sh.status === "approved",
      );
  const e = index
    ? index.events.get(j.source)
    : s.creditEvents.find((e) => e.id === j.source);
  if (e?.reading) {
    const r = index
      ? index.readings.get(e.reading)
      : s.readings.find((r) => r.id === e.reading);
    if (r?.approval?.status === "pending") return false;
  }
  return (
    !e?.shift ||
    (index
      ? index.approvedShifts.has(e.shift)
      : s.shifts.some((sh) => sh.id === e.shift && sh.status === "approved"))
  );
}
function ledger(name: string, paise: number) {
  return `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xml(name)}</LEDGERNAME><ISDEEMEDPOSITIVE>${paise < 0 ? "Yes" : "No"}</ISDEEMEDPOSITIVE><AMOUNT>${(paise / 100).toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
}
export function voucherXML(
  s: State,
  j: AccountingJob,
  index?: ReturnType<typeof accountingIndex>,
) {
  const event = index
    ? index.events.get(j.source)
    : s.creditEvents.find((e) => e.id === j.source);
  const customer = event
    ? index
      ? index.customers.get(event.customer)?.name
      : s.customers.find((c) => c.id === event.customer)?.name
    : undefined;
  const type =
    j.kind === "receipt"
      ? "Receipt"
      : j.kind === "sale" || j.kind === "station-sales"
        ? "Sales"
        : j.kind === "expense" || j.kind === "refund"
          ? "Payment"
          : "Journal";
  let entries: string;
  if (
    j.kind.startsWith("station-sales") &&
    j.cash !== undefined &&
    j.digital !== undefined
  ) {
    entries =
      ledger("Cash", -j.cash) +
      ledger("Digital Clearing", -j.digital) +
      (j.difference ? ledger("Cash Differences", -j.difference) : "") +
      ledger("Fuel Sales", j.amount);
  } else {
    const debit = j.kind.startsWith("expense")
      ? "Operating Expenses"
      : j.kind === "receipt"
        ? "Cash"
        : (customer ?? "Cash");
    const credit =
      j.kind.startsWith("expense") || j.kind === "refund"
        ? "Cash"
        : j.kind === "receipt"
          ? (customer ?? "Customer Advances")
          : "Fuel Sales";
    const amount = j.kind === "receipt" ? -j.amount : j.amount;
    entries = ledger(debit, -amount) + ledger(credit, amount);
  }
  return `<VOUCHER VCHTYPE="${type}" ACTION="Create"><DATE>${localDate(j.at).replaceAll("-", "")}</DATE><GUID>${xml(j.id)}</GUID><VOUCHERNUMBER>${xml(j.id)}</VOUCHERNUMBER><VOUCHERTYPENAME>${type}</VOUCHERTYPENAME><NARRATION>${xml(`${j.kind}: ${j.source}`)}</NARRATION>${entries}</VOUCHER>`;
}
export function tallyEnvelope(s: State, jobs: AccountingJob[]) {
  const index = accountingIndex(s);
  return `<?xml version="1.0" encoding="UTF-8"?><ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC><REQUESTDATA>${jobs
    .filter((j) => j.amount !== 0 || j.cash || j.digital || j.difference)
    .map(
      (j) =>
        `<TALLYMESSAGE xmlns:UDF="TallyUDF">${voucherXML(s, j, index)}</TALLYMESSAGE>`,
    )
    .join("")}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
}
export function csv(rows: unknown[][]) {
  return rows
    .map((row) =>
      row
        .map((value) => {
          let s = String(value ?? "");
          if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
}

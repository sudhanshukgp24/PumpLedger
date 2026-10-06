import { readingDifference } from "@/lib/reading-payments";
import { currentUser } from "@/lib/auth";
import { readState } from "@/lib/store";
import { accountBalance, shiftTotals, localDate, dateTime } from "@/lib/domain";
import { validBusinessDate } from "@/lib/reporting";
import {
  csv,
  eligible,
  tallyEnvelope,
  accountingIndex,
  filterPostings,
} from "@/lib/accounting";
export async function GET(request: Request) {
  const a = await currentUser();
  if (!a) return new Response("Sign in required", { status: 401 });
  const url = new URL(request.url);
  const format = url.searchParams.get("format");
  const s = readState(a.tenant, a.outlet);
  const from = url.searchParams.get("from") ?? "",
    to = url.searchParams.get("to") ?? "";
  if (
    (from && !validBusinessDate(from)) ||
    (to && !validBusinessDate(to)) ||
    (from && to && from > to)
  )
    return new Response("Choose a valid business-date range", { status: 400 });
  const send = (body: string, name: string, type = "text/csv") =>
    new Response(body, {
      headers: {
        "Content-Type": `${type}; charset=utf-8`,
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  if (format === "statement") {
    const c = s.customers.find(
      (c) => c.id === url.searchParams.get("customer"),
    );
    if (
      !c ||
      a.role === "customer" ||
      a.role === "operator" ||
      (a.role === "fleet" && a.customerId !== c.id) ||
      (a.role !== "owner" && !c.outlets.some((o) => a.outlets?.includes(o)))
    )
      return new Response("Not found", { status: 404 });
    const balance = accountBalance(s, c);
    return send(
      csv([
        ["Customer", c.name, "Model", c.model],
        ["Available paise", balance.available],
        ["Date", "Kind", "Debit (+) / credit (-) paise", "Reference"],
        ...s.creditEvents
          .filter((e) => e.customer === c.id)
          .map((e) => [e.at, e.kind, e.amount, e.reference]),
      ]),
      "customer-statement.csv",
    );
  }
  if (!["owner", "supervisor", "accountant"].includes(a.role))
    return new Response("Access denied", { status: 403 });
  if (format === "reading") {
    const r = s.readings.find((r) => r.id === url.searchParams.get("reading"));
    if (!r) return new Response("Reading not found", { status: 404 });
    return send(
      JSON.stringify({
        reading: r,
        outlet: s.outlets.find((o) => o.id === r.outlet)?.name,
        generatedAt: new Date().toISOString(),
      }),
      "station-reading.json",
      "application/json",
    );
  }
  if (format === "report") {
    const sh = s.shifts.find((sh) => sh.id === url.searchParams.get("shift"));
    if (!sh || !sh.report)
      return new Response("Approved report not found", { status: 404 });
    return send(sh.report, "approved-shift-report.json", "application/json");
  }
  if (format === "tally" || format === "accounting") {
    const index = accountingIndex(s);
    const permittedJobs = s.accounting.filter(
      (j) =>
        (a.outlet === "all" || j.outlet === a.outlet) && eligible(s, j, index),
    );
    const jobs = filterPostings(
      s,
      permittedJobs,
      {
        from,
        to,
        status: url.searchParams.get("status") ?? "",
        kind: url.searchParams.get("kind") ?? "",
        q: url.searchParams.get("q") ?? "",
      },
      index,
    );
    return format === "tally"
      ? send(
          tallyEnvelope(s, jobs),
          "pump-ledger-vouchers.xml",
          "application/xml",
        )
      : send(
          csv([
            ["Voucher ID", "Source", "Kind", "Amount paise", "Outlet", "Date"],
            ...jobs.map((j) => [
              j.id,
              j.source,
              j.kind,
              j.amount,
              j.outlet,
              j.at,
            ]),
          ]),
          "accounting.csv",
        );
  }
  if (format === "sales" || format === "reading-sales") {
    const needle = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
    const pumpName = (id: string) =>
      s.outlets.find((o) => o.id === id)?.name ?? id;
    return send(
      csv([
        [
          "Reading / legacy session",
          "Business date",
          "Status",
          "Net sale paise",
          "Cash/digital paise",
          "Account sales paise",
          "Difference paise",
          "Pump",
          "Nozzle",
          "Fuel",
          "Quantity",
          "Unit",
          "Opening meter",
          "Closing meter",
          "Cash paise",
          "Digital paise",
          "UPI paise",
          "Card paise",
        ],
        ...s.readings
          .filter(
            (r) =>
              (!url.searchParams.get("from") ||
                r.businessDate >= url.searchParams.get("from")!) &&
              (!url.searchParams.get("to") ||
                r.businessDate <= url.searchParams.get("to")!),
          )
          .filter(
            (r) =>
              (!url.searchParams.get("nozzleName") ||
                r.nozzleName === url.searchParams.get("nozzleName")) &&
              (!url.searchParams.get("fuel") ||
                r.productName === url.searchParams.get("fuel")) &&
              (!url.searchParams.get("unit") ||
                r.unit === url.searchParams.get("unit")) &&
              (!needle ||
                [
                  r.reference,
                  r.nozzleName,
                  r.productName,
                  pumpName(r.outlet),
                  r.businessDate,
                  dateTime(r.at),
                ]
                  .join(" ")
                  .toLowerCase()
                  .includes(needle)),
          )
          .map((r) => [
            r.reference,
            r.businessDate,
            r.approval?.status === "pending"
              ? "awaiting-owner-approval"
              : r.approval?.status === "approved"
                ? "variance-approved"
                : "posted",
            r.sale,
            r.cash + r.digital,
            r.credit,
            readingDifference(r),
            pumpName(r.outlet),
            r.nozzleName,
            r.productName,
            r.quantity,
            r.unit,
            r.opening,
            r.closing,
            r.cash,
            r.digital,
            r.upi ?? "",
            r.card ?? "",
          ]),
        ...s.shifts
          .filter(
            (sh) =>
              format !== "reading-sales" &&
              (!url.searchParams.get("from") ||
                (sh.businessDate ?? localDate(sh.startedAt)) >=
                  url.searchParams.get("from")!) &&
              (!url.searchParams.get("to") ||
                (sh.businessDate ?? localDate(sh.startedAt)) <=
                  url.searchParams.get("to")!),
          )
          .map((sh) => {
            const t = shiftTotals(sh);
            return [
              sh.name,
              sh.businessDate ?? localDate(sh.startedAt),
              sh.status,
              t.sale,
              t.collections,
              t.credit,
              t.difference,
              pumpName(sh.outlet ?? "main"),
              "",
              "",
              "",
              "",
              "",
              "",
              "",
              "",
              "",
              "",
            ];
          }),
      ]),
      "sales.csv",
    );
  }
  return new Response("Unsupported export", { status: 400 });
}

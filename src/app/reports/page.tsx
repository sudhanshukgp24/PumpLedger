import { readingDifference } from "@/lib/reading-payments";
import Link from "next/link";
import { pageData } from "@/lib/page-data";
import { audit } from "@/lib/store";
import {
  rupees,
  shiftTotals,
  localDate,
  dateTime,
  quantity,
} from "@/lib/domain";
import { Shell, Badge, MoneyMetric } from "../components";
import PrintButton from "./print-button";
import { paginate } from "@/lib/pagination";
import HistoryPagination from "../history-pagination";
import PeriodFilter from "../period-filter";
import { resolvePeriod, inPeriod, salesSummary } from "@/lib/reporting";
export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    from?: string;
    to?: string;
    readingsPage?: string;
    shiftsPage?: string;
  }>;
}) {
  const {
    user,
    state: s,
    team,
  } = await pageData(["owner", "supervisor", "accountant"]);
  const query = await searchParams;
  const period = resolvePeriod(s, query, "all");
  const { from, to } = period;
  const summary = salesSummary(s, period);
  const shifts = s.shifts.filter((sh) =>
    inPeriod(sh.businessDate ?? localDate(sh.startedAt), period),
  );
  const readings = s.readings.filter((r) => inPeriod(r.businessDate, period));
  const readingHistory = paginate(
    readings.slice().reverse(),
    query.readingsPage,
    20,
  );
  const shiftHistory = paginate(shifts.slice().reverse(), query.shiftsPage, 20);
  return (
    <Shell
      user={user}
      outlet={user.outlet === "all" ? "All pumps" : s.outlet}
      active="/reports"
    >
      <div className="page-heading">
        <div>
          <span className="eyebrow">REVIEWABLE RECORDS</span>
          <h1>Reports</h1>
          <p>
            {from || "First recorded day"} → {to || "Latest recorded day"} · INR
            · Generated {dateTime(new Date().toISOString())}
          </p>
        </div>
        <PrintButton />
      </div>
      <PeriodFilter period={period} path="/reports" />
      <div className="summary-strip">
        <div>
          <small>Period sales</small>
          <MoneyMetric value={summary.sale} />
        </div>
        <div>
          <small>Cash & digital</small>
          <MoneyMetric value={summary.cash + summary.digital} />
        </div>
        <div>
          <small>Credit sales</small>
          <MoneyMetric value={summary.credit} />
        </div>
        <div>
          <small>Sales records</small>
          <strong>{quantity(summary.records)}</strong>
        </div>
      </div>
      {!period.error && (
        <p>
          <a
            className="secondary"
            href={`/api/export?format=sales&from=${from}&to=${to}`}
          >
            Download complete period sales CSV →
          </a>
        </p>
      )}
      <section className="panel">
        <h2>Fuel sold by product and unit</h2>
        <div className="inline-metrics">
          {summary.fuels.map((p) => (
            <div key={`${p.name}:${p.unit}`}>
              <small>{p.name}</small>
              <strong>
                {quantity(p.quantity)} {p.unit}
              </strong>
            </div>
          ))}
        </div>
        <p className="muted">
          Litres and kilograms are never combined into one quantity.
        </p>
      </section>
      <section className="panel">
        <h2>Station operating report</h2>
        <p className="muted">
          Readings retain calculated sales and actual payments. Mismatches await
          owner approval. Historical signed-off sessions have a preserved
          downloadable approval snapshot. Digital receipts do not imply bank
          settlement. The table is paged; product totals and downloaded CSV
          include the entire selected period.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Reading / legacy session</th>
                <th>Pump</th>
                <th>State</th>
                <th>Net sale</th>
                <th>Cash & digital</th>
                <th>Account fueling</th>
                <th>Difference</th>
              </tr>
            </thead>
            <tbody>
              {readingHistory.rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link href={`/readings/${r.id}`}>{r.reference}</Link>
                    <small>{r.businessDate}</small>
                  </td>
                  <td>{s.outlets.find((o) => o.id === r.outlet)?.name}</td>
                  <td>
                    {r.approval?.status === "pending"
                      ? "Awaiting owner approval"
                      : r.approval?.status === "approved"
                        ? "Variance approved"
                        : "Posted"}
                  </td>
                  <td>{rupees(r.sale)}</td>
                  <td>{rupees(r.cash + r.digital)}</td>
                  <td>{rupees(r.credit)}</td>
                  <td>{rupees(readingDifference(r))}</td>
                </tr>
              ))}
              {shiftHistory.rows.map((sh) => {
                const t = shiftTotals(sh);
                return (
                  <tr key={sh.id}>
                    <td>
                      <Link href={`/readings/legacy/${sh.id}`}>{sh.name}</Link>
                      <small>{sh.businessDate}</small>
                    </td>
                    <td>{s.outlets.find((o) => o.id === sh.outlet)?.name}</td>
                    <td>
                      <Badge status={sh.status} />
                    </td>
                    <td>{rupees(t.sale)}</td>
                    <td>{rupees(t.collections)}</td>
                    <td>{rupees(t.credit)}</td>
                    <td>
                      {t.difference === null ? "Pending" : rupees(t.difference)}
                    </td>
                  </tr>
                );
              })}
              {!shifts.length && !readings.length && (
                <tr>
                  <td colSpan={7} className="empty-cell">
                    No reading sales in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <HistoryPagination
          pagination={readingHistory}
          path="/reports"
          parameter="readingsPage"
          query={query}
        />
        <HistoryPagination
          pagination={shiftHistory}
          path="/reports"
          parameter="shiftsPage"
          query={query}
        />
      </section>
      <section className="panel">
        <h2>Individual differences</h2>
        {shifts.flatMap((sh) =>
          shiftTotals(sh)
            .rows.filter((r) => r.ready && r.difference !== 0)
            .map((r) => (
              <div className="config-row" key={`${sh.id}-${r.operator}`}>
                <span>
                  {sh.name} · {team.find((u) => u.id === r.operator)?.name}
                </span>
                <strong>
                  {rupees(r.difference!)}{" "}
                  {r.difference! < 0 ? "short" : "extra"}
                </strong>
              </div>
            )),
        )}
      </section>
      <section className="panel">
        <h2>Recent audit events</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Action</th>
                <th>Actor</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {audit(user.tenant)
                .filter(
                  (a) =>
                    user.role === "owner" ||
                    JSON.parse(a.detail).outlet === (user.outlet ?? "main"),
                )
                .map((a) => (
                  <tr key={a.id}>
                    <td>{a.action}</td>
                    <td>{a.name}</td>
                    <td>{dateTime(a.at)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </Shell>
  );
}

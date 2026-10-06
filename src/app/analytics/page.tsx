import Link from "next/link";
import { pageData } from "@/lib/page-data";
import { localDate, rupees, quantity, accountBalance } from "@/lib/domain";
import {
  resolvePeriod,
  previousPeriod,
  salesSummary,
  salesBuckets,
  customerAging,
  inPeriod,
  type PeriodQuery,
} from "@/lib/reporting";
import { Shell, MoneyMetric } from "../components";
import PeriodFilter from "../period-filter";
import PerformanceChart from "../performance-chart";
import PaymentMix from "../payment-mix";
export default async function Analytics({
  searchParams,
}: {
  searchParams: Promise<PeriodQuery>;
}) {
  const {
    user,
    state: s,
    team,
  } = await pageData(["owner", "supervisor", "accountant"]);
  const period = resolvePeriod(s, await searchParams);
  const summary = salesSummary(s, period),
    prior = salesSummary(s, previousPeriod(period));
  const comparison = prior.sale
    ? ((summary.sale - prior.sale) / prior.sale) * 100
    : null;
  const shifts = s.employeeShifts.filter((sh) =>
    inPeriod(localDate(sh.startsAt), period),
  );
  const customers = s.customers.filter(
    (c) => user.outlet === "all" || c.outlets.includes(user.outlet ?? "main"),
  );
  const staff = team.filter(
    (u) =>
      u.role === "operator" &&
      (user.outlet === "all" || u.outlets?.includes(user.outlet ?? "main")),
  );
  return (
    <Shell user={user} outlet={s.outlet} active="/analytics">
      <div className="page-heading">
        <div>
          <span className="eyebrow">PERFORMANCE & TRENDS</span>
          <h1>Analytics</h1>
          <p>Sales performance and account exposure.</p>
        </div>
        <Link
          className="secondary"
          href={`/reports?from=${period.from}&to=${period.to}`}
        >
          View period report →
        </Link>
      </div>
      <PeriodFilter period={period} path="/analytics" />
      <div className="summary-strip">
        <div>
          <small>Period net sales</small>
          <MoneyMetric value={summary.sale} />
          <span className="metric-context">{period.days} calendar days</span>
        </div>
        <div>
          <small>Daily average</small>
          <MoneyMetric
            value={period.days ? Math.round(summary.sale / period.days) : 0}
          />
          <span className="metric-context">
            Includes days with no recorded sales
          </span>
        </div>
        <div>
          <small>Previous equal period</small>
          <strong>
            {comparison === null
              ? "No baseline"
              : `${comparison >= 0 ? "+" : ""}${comparison.toFixed(1)}%`}
          </strong>
          <span className="metric-context">
            Compared with preceding {period.days} days
          </span>
        </div>
        <div>
          <small>Sales records</small>
          <strong>{quantity(summary.records)}</strong>
          <span className="metric-context">
            Meter readings and legacy sessions
          </span>
        </div>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <h2>Sales trend</h2>
          <span className="muted">
            Daily, weekly or monthly view adapts to the period
          </span>
        </div>
        <PerformanceChart
          key={`${period.from}:${period.to}`}
          buckets={salesBuckets(summary, period)}
          label={period.label}
        />
      </section>
      <div className="insight-grid">
        <section className="panel">
          <h2>Fuel performance</h2>
          <div className="fuel-performance-grid">
            {summary.fuels.map((f) => (
              <div
                className={`fuel-performance ${f.unit === "kg" ? "cng" : f.name.toLowerCase().includes("diesel") ? "diesel" : "petrol"}`}
                key={`${f.name}:${f.unit}`}
              >
                <span className="fuel-label">{f.name}</span>
                <strong>
                  {quantity(f.quantity)} <small>{f.unit}</small>
                </strong>
                <span>{rupees(f.sale)}</span>
              </div>
            ))}
            {!summary.fuels.length && (
              <p>No recorded fuel sales in this period.</p>
            )}
          </div>
          <p className="muted">
            Matching fuel names are grouped across pumps. Litres and kilograms
            stay separate.
          </p>
        </section>
        <section className="panel">
          <h2>Payment mix</h2>
          <PaymentMix
            cash={summary.cash}
            digital={summary.digital}
            credit={summary.credit}
          />
        </section>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <h2>Pump performance</h2>
          <span className="muted">{period.label} · selected scope</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Pump</th>
                <th>Sales</th>
                <th>Share of sales</th>
                <th>Liquid fuel</th>
                <th>CNG</th>
                <th>Records</th>
              </tr>
            </thead>
            <tbody>
              {summary.stations.map((row) => (
                <tr key={row.outlet}>
                  <td>
                    {s.outlets.find((o) => o.id === row.outlet)?.name ??
                      row.outlet}
                  </td>
                  <td>{rupees(row.sale)}</td>
                  <td>
                    {summary.sale
                      ? ((row.sale / summary.sale) * 100).toFixed(1)
                      : "0"}
                    %
                  </td>
                  <td>{quantity(row.litresMilli / 1000)} L</td>
                  <td>
                    {row.kilogramsMilli
                      ? `${quantity(row.kilogramsMilli / 1000)} kg`
                      : "—"}
                  </td>
                  <td>{quantity(row.records)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!summary.stations.length && <p>No pump activity in this period.</p>}
      </section>
      <div className="insight-grid">
        <section className="panel">
          <div className="panel-heading">
            <h2>Customer exposure</h2>
            <Link href="/customers" className="text-link">
              Review accounts →
            </Link>
          </div>
          <p className="muted">
            Current balances, independent of the sales period. Shared accounts
            include all participating pumps. Overdue uses estimated FIFO payment
            allocation.
          </p>
          {customers.map((c) => {
            const b = accountBalance(s, c),
              aging = customerAging(s, c);
            return (
              <div className="exposure-row" key={c.id}>
                <div>
                  <strong>{c.name}</strong>
                  <small>
                    {c.model === "prepaid"
                      ? "Advance balance"
                      : "Outstanding debt"}
                  </small>
                </div>
                <div>
                  <b>{rupees(c.model === "prepaid" ? b.balance : b.debt)}</b>
                  {aging.overdue > 0 && (
                    <small className="status-warning">
                      {rupees(aging.overdue)} overdue
                    </small>
                  )}
                </div>
              </div>
            );
          })}
          {!customers.length && <p>No participating customer accounts.</p>}
        </section>
        <section className="panel">
          <h2>Staffing overview</h2>
          <div className="inline-metrics">
            <div>
              <small>Employee shifts in period</small>
              <strong>{quantity(shifts.length)}</strong>
            </div>
            <div>
              <small>Assigned employees</small>
              <strong>
                {new Set(shifts.flatMap((sh) => sh.employees)).size}
              </strong>
            </div>
          </div>
          <p className="muted">
            Assignments show scheduled work. Attendance and payroll are separate
            records.
          </p>
          <details className="staff-breakdown">
            <summary>Employee assignment breakdown ({staff.length})</summary>
            {staff.map((u) => (
              <div className="config-row" key={u.id}>
                <strong>{u.name}</strong>
                <span>
                  {shifts.filter((sh) => sh.employees.includes(u.id)).length}{" "}
                  shifts
                </span>
              </div>
            ))}
          </details>
          <Link className="text-link" href="/shifts">
            Manage employee shifts →
          </Link>
        </section>
      </div>
      {s.members.length > 0 && (
        <section className="panel">
          <h2>Loyalty engagement</h2>
          <p>
            {s.members.length} enrolled members ·{" "}
            {
              new Set(
                s.rewards
                  .filter(
                    (e) =>
                      e.kind === "earn" &&
                      e.amount > 0 &&
                      inPeriod(localDate(e.at), period),
                  )
                  .map((e) => e.member),
              ).size
            }{" "}
            purchasing members in period
          </p>
          <Link href="/loyalty" className="text-link">
            Review loyalty activity →
          </Link>
        </section>
      )}
    </Shell>
  );
}

import { notificationSeen } from "@/lib/notifications";
import RecordPreview from "./record-preview";
import Link from "next/link";
import {
  ArrowUpRight,
  Building2,
  Users,
  ScanLine,
  Boxes,
  TrendingUp,
  Wallet,
  ReceiptIndianRupee,
} from "lucide-react";
import { workspaceChecklist } from "@/lib/onboarding";
import StationScene from "./station-scene";
import { switchOutlet } from "./actions";
import { currentUser, staffUser } from "@/lib/auth";
import { readState, users } from "@/lib/store";
import { localDate, bookStock, dateTime, quantity, rupees } from "@/lib/domain";
import { Shell, Notice, Form, MoneyMetric } from "./components";
import Welcome from "./welcome/page";
import PeriodFilter from "./period-filter";
import PerformanceChart from "./performance-chart";
import PaymentMix from "./payment-mix";
import {
  resolvePeriod,
  salesSummary,
  previousPeriod,
  salesBuckets,
  availableDigitalReceipts,
  customerAging,
  stockCover,
  inPeriod,
  type PeriodQuery,
} from "@/lib/reporting";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<PeriodQuery & { error?: string; saved?: string }>;
}) {
  if (!(await currentUser())) return <Welcome />;
  const user = await staffUser();
  const s = readState(user.tenant, user.outlet);
  const team = users(user.tenant);
  const query = await searchParams;
  const period = resolvePeriod(s, query);
  const summary = salesSummary(s, period);
  const previous = salesSummary(s, previousPeriod(period));
  const network =
    user.role === "owner"
      ? salesSummary(readState(user.tenant), period)
      : summary;
  const comparison = previous.sale
    ? ((summary.sale - previous.sale) / previous.sale) * 100
    : null;
  const outstandingDigital = availableDigitalReceipts(s);
  const customerBalances = s.customers
    .filter(
      (c) => user.outlet === "all" || c.outlets.includes(user.outlet ?? "main"),
    )
    .map((c) => ({ customer: c, ...customerAging(s, c) }));
  const overdue = customerBalances.reduce((n, c) => n + c.overdue, 0);
  const manage = ["owner", "supervisor"].includes(user.role);
  const employees = s.employeeShifts.filter(
    (sh) => user.role !== "operator" || sh.employees.includes(user.id),
  );
  const sale = summary.sale,
    cashDigital = summary.cash + summary.digital,
    credit = summary.credit;
  const today = localDate();
  const checklist =
    user.role === "owner" && user.outlet !== "all"
      ? workspaceChecklist(user)
      : [];
  const completed = checklist.filter((step) => step.done).length;
  const next = checklist.find((step) => !step.done);
  const lowStock = s.tanks.filter(
    (t) => bookStock(s, t.id) <= (t.reserve ?? 1000),
  );
  const legacy = s.shifts.filter((sh) => sh.status !== "approved");
  const unread = s.alerts.filter(
    (a) =>
      (user.role === "owner" ? !notificationSeen(a, user.id) : !a.read) &&
      (!a.ownerOnly || user.role === "owner"),
  );
  const lastDate = s.readings.reduce(
    (latest, r) => (r.businessDate > latest ? r.businessDate : latest),
    "",
  );
  const capturedToday = new Set(
    s.readings.filter((r) => r.businessDate === today).map((r) => r.nozzle),
  ).size;
  const orderedReadings = s.readings
    .filter((r) => inPeriod(r.businessDate, period))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const seenOutlets = new Set<string>();
  const recentReadings = orderedReadings
    .filter((r) => {
      if (user.outlet !== "all") return true;
      if (seenOutlets.has(r.outlet)) return false;
      seenOutlets.add(r.outlet);
      return true;
    })
    .slice(0, 3);
  return (
    <Shell
      user={user}
      outlet={user.outlet === "all" ? "All pumps" : s.outlet}
      active="/"
    >
      <Notice {...await searchParams} />
      <section className="overview-hero">
        <div className="page-heading">
          <div>
            <span className="eyebrow">
              {user.outlet === "all"
                ? "YOUR PUMP NETWORK"
                : "STATION AT A GLANCE"}
            </span>
            <h1>Station overview</h1>
            <p>Sales, stock and station activity.</p>
          </div>
          <Link
            className="primary"
            href={user.role === "operator" ? "/shifts" : "/readings"}
          >
            {manage
              ? "Record readings"
              : user.role === "operator"
                ? "My employee shifts"
                : "View readings"}
          </Link>
        </div>
        <StationScene />
      </section>
      {user.role !== "operator" && (
        <>
          <PeriodFilter period={period} path="/" />
          <div className="data-freshness">
            <span
              className={`freshness-dot ${capturedToday ? "current" : ""}`}
            />
            <span>
              {capturedToday} of {s.nozzles.length} nozzles recorded today ·
              Last reading {lastDate || "not recorded"}. Today may be
              incomplete.
            </span>
            <Link href="/readings">View readings →</Link>
          </div>
        </>
      )}
      {user.role !== "operator" && (
        <section className="summary-strip">
          <div>
            <small>
              <TrendingUp size={15} aria-hidden="true" /> Period sales
            </small>
            <MoneyMetric value={sale} />
            <span className="metric-context">
              {comparison === null
                ? "No prior-period baseline"
                : `${comparison >= 0 ? "+" : ""}${comparison.toFixed(1)}% vs previous ${period.days} days`}
            </span>
          </div>
          <div>
            <small>
              <Wallet size={15} aria-hidden="true" /> Cash & digital
            </small>
            <MoneyMetric value={cashDigital} />
            <span className="metric-context">
              Recorded payments in this period
            </span>
          </div>
          <div>
            <small>
              <ReceiptIndianRupee size={15} aria-hidden="true" /> Customer
              credit sales
            </small>
            <MoneyMetric value={credit} />
            <span className="metric-context">
              Sales on account, before repayments
            </span>
          </div>
          <div>
            <small>
              <ScanLine size={15} aria-hidden="true" /> Sales records
            </small>
            <strong>{quantity(summary.records)}</strong>
            <span className="metric-context">
              {period.from} → {period.to}
            </span>
          </div>
        </section>
      )}
      <div className="quick-actions" aria-label="Station shortcuts">
        <Link href="/shifts">
          <Users size={18} />
          <span>
            Employee shifts
            <small>
              {
                employees.filter(
                  (sh) => sh.status === "active" || sh.status === "scheduled",
                ).length
              }{" "}
              active or upcoming
            </small>
          </span>
          <ArrowUpRight size={16} />
        </Link>
        {user.role !== "operator" && (
          <>
            <Link href="/readings">
              <ScanLine size={18} />
              <span>
                Station readings<small>Readings and payments together</small>
              </span>
              <ArrowUpRight size={16} />
            </Link>
            <Link href="/stock">
              <Boxes size={18} />
              <span>
                Fuel inventory<small>{s.tanks.length} configured tanks</small>
              </span>
              <ArrowUpRight size={16} />
            </Link>
          </>
        )}
      </div>
      {user.role !== "operator" && (
        <div className="overview-insights">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">{period.label.toUpperCase()}</span>
                <h2>Sales at a glance</h2>
              </div>
              <Link
                className="text-link"
                href={`/analytics?period=custom&from=${period.from}&to=${period.to}`}
              >
                Explore trends <ArrowUpRight size={15} />
              </Link>
            </div>
            <PerformanceChart
              key={`${period.from}:${period.to}`}
              buckets={salesBuckets(summary, period)}
              label={period.label}
            />
          </section>
          <section className="panel attention-panel">
            <span className="eyebrow">WHAT’S NEXT</span>
            <h2>Keep your station moving.</h2>
            {next ? (
              <div className="next-step-card">
                <p>Station setup</p>
                <strong>{next.title}</strong>
                <div
                  className="progress"
                  role="progressbar"
                  aria-label="Station setup progress"
                  aria-valuemin={0}
                  aria-valuemax={checklist.length}
                  aria-valuenow={completed}
                >
                  <span
                    style={{
                      width: `${(completed / checklist.length) * 100}%`,
                    }}
                  />
                </div>
                <small>
                  {completed} of {checklist.length} steps complete
                </small>
                <Link className="text-link" href="/onboarding">
                  Continue setup <ArrowUpRight size={15} />
                </Link>
              </div>
            ) : (
              <p className="muted">
                Review the areas that need attention, then record your next
                sale.
              </p>
            )}
            <div className="attention-list">
              <Link href="/finance">
                <span>Digital receipts awaiting settlement</span>
                <b
                  className={
                    outstandingDigital.length
                      ? "attention-count warning"
                      : "attention-count"
                  }
                >
                  {quantity(outstandingDigital.length)}
                </b>
              </Link>
              <Link href="/customers">
                <span>Overdue customer balances · current</span>
                <b
                  className={
                    overdue ? "attention-count warning" : "attention-count"
                  }
                >
                  {rupees(overdue)}
                </b>
              </Link>
              <Link href="/stock">
                <span>Low-stock tanks</span>
                <b
                  className={
                    lowStock.length
                      ? "attention-count warning"
                      : "attention-count"
                  }
                >
                  {lowStock.length}
                </b>
              </Link>
              {manage && (
                <Link href="/readings/legacy">
                  <span>Historical sessions to finish</span>
                  <b
                    className={
                      legacy.length
                        ? "attention-count warning"
                        : "attention-count"
                    }
                  >
                    {legacy.length}
                  </b>
                </Link>
              )}
              {manage && unread.length > 0 && (
                <a href="#station-alerts">
                  <span>Unread station alerts</span>
                  <b className="attention-count warning">{unread.length}</b>
                </a>
              )}
            </div>
          </section>
        </div>
      )}
      {user.role !== "operator" && (
        <div className="insight-grid">
          <section className="panel">
            <div className="panel-heading">
              <h2>Payment mix</h2>
              <span className="muted">{period.label}</span>
            </div>
            <PaymentMix
              cash={summary.cash}
              digital={summary.digital}
              credit={summary.credit}
            />
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h2>Fuel performance</h2>
              <span className="muted">Litres and kg stay separate</span>
            </div>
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
                  <span>{rupees(f.sale)} in sales</span>
                </div>
              ))}
              {!summary.fuels.length && (
                <p className="empty-cell">
                  No fuel sales recorded in this period.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
      {user.role === "owner" && (
        <section className="panel">
          <div className="panel-heading">
            <h2>My pumps</h2>
            <span className="muted">Network comparison · {period.label}</span>
            <Link className="text-link" href="/setup">
              Add or manage pumps →
            </Link>
          </div>
          <div className="pump-grid">
            {s.outlets.map((o) => {
              const performance = network.stations.find(
                (row) => row.outlet === o.id,
              );
              return (
                <div
                  className={`pump-card ${o.id === user.outlet ? "selected" : ""}`}
                  key={o.id}
                >
                  <div className="pump-card-icon">
                    <Building2 size={23} />
                  </div>
                  <h3>{o.name}</h3>
                  <p className="muted">
                    {[o.city, o.state].filter(Boolean).join(", ") ||
                      "Location not entered"}
                  </p>
                  <div className="pump-performance">
                    {performance ? (
                      <MoneyMetric value={performance.sale} />
                    ) : (
                      <strong>No period sales</strong>
                    )}
                    <small>
                      {quantity((performance?.litresMilli ?? 0) / 1000)} L
                      {performance?.kilogramsMilli
                        ? ` · ${quantity(performance.kilogramsMilli / 1000)} kg`
                        : ""}
                    </small>
                    <small>
                      {performance?.latest
                        ? `Last activity ${performance.latest}`
                        : "No recorded activity in period"}
                    </small>
                  </div>
                  <span className="badge neutral">
                    {o.active === false
                      ? "Archived"
                      : o.id === user.outlet
                        ? "Selected pump"
                        : "Saved pump"}
                  </span>
                  {o.active !== false && o.id !== user.outlet && (
                    <form action={switchOutlet} className="pump-select">
                      <input type="hidden" name="outlet" value={o.id} />
                      <button className="text-link">
                        Open station <ArrowUpRight size={15} />
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
      <div className="dashboard-grid">
        <details
          className="panel dashboard-team"
          open={
            employees.some(
              (sh) => sh.status === "active" || sh.status === "scheduled",
            ) || employees.length < 10
          }
        >
          <summary>
            Employee shift overview ·{" "}
            {
              employees.filter(
                (sh) => sh.status === "active" || sh.status === "scheduled",
              ).length
            }{" "}
            active or upcoming
          </summary>
          <div className="panel-heading">
            <h2>Employee shifts</h2>
            <Link className="text-link" href="/shifts">
              Manage employees →
            </Link>
          </div>
          {employees
            .slice(-3)
            .reverse()
            .map((sh) => (
              <div className="record-card" key={sh.id}>
                <Link className="text-link" href={`/shifts/${sh.id}`}>
                  {sh.name} →
                </Link>
                <p>
                  {dateTime(sh.startsAt)} → {dateTime(sh.endsAt)} · {sh.status}
                </p>
                <small>
                  {sh.employees
                    .map(
                      (id) =>
                        team.find((u) => u.id === id)?.name ??
                        "Former employee",
                    )
                    .join(", ")}
                </small>
              </div>
            ))}
          {!employees.length && (
            <div className="task-empty">
              <Users size={28} aria-hidden="true" />
              <h3>
                {user.role === "operator"
                  ? "Your assigned shifts will appear here."
                  : "Give your team a clear plan."}
              </h3>
              <p>
                No employee shifts assigned yet. Managers can record readings
                independently.
              </p>
              {manage && (
                <Link className="secondary" href="/shifts">
                  Assign an employee shift →
                </Link>
              )}
            </div>
          )}
        </details>
        {user.role !== "operator" && (
          <section className="panel">
            <div className="panel-heading">
              <h2>Fuel stock</h2>
              <Link className="text-link" href="/stock">
                View stock →
              </Link>
            </div>
            <div className="dashboard-stock-grid">
              {s.tanks
                .map((t) => ({
                  tank: t,
                  stock: bookStock(s, t.id),
                  use: stockCover(s, t.id, today),
                }))
                .sort(
                  (a, b) =>
                    (a.use ? a.stock / a.use : Infinity) -
                    (b.use ? b.stock / b.use : Infinity),
                )
                .slice(0, 3)
                .map(({ tank: t, stock, use }) => (
                  <div className="tank-mini" key={t.id}>
                    <div>
                      <strong>{t.name}</strong>
                      <b>{quantity(stock)} L</b>
                    </div>
                    <div className="progress">
                      <span
                        style={{
                          width: `${Math.max(0, Math.min(100, (stock / t.capacity) * 100))}%`,
                        }}
                      />
                    </div>
                    <small>
                      {use
                        ? `${(stock / use).toFixed(1)} days estimated cover`
                        : "No recent outflow"}{" "}
                      · {quantity(t.capacity)} L capacity
                    </small>
                    {stock <= (t.reserve ?? 1000) && (
                      <small className="status-warning">
                        Below reserve · Review delivery
                      </small>
                    )}
                  </div>
                ))}
            </div>
            <p className="muted">
              Lowest estimated cover first, using the last 7 completed days.{" "}
              {s.tanks.length > 3
                ? `${s.tanks.length - 3} more tanks available in Tank stock.`
                : ""}
            </p>
            {!s.tanks.length && (
              <p>
                Configure products, tanks and nozzle references in Station
                setup.
              </p>
            )}
          </section>
        )}
      </div>
      {user.role !== "operator" && (
        <section className="panel">
          <div className="panel-heading">
            <h2>
              {user.outlet === "all"
                ? "Latest reading per pump"
                : "Latest readings in period"}
            </h2>
            <Link className="text-link" href="/readings">
              All readings →
            </Link>
          </div>
          <div className="activity-list">
            {recentReadings.map((r) => (
              <RecordPreview
                key={r.id}
                row={{
                  ...r,
                  pump:
                    s.outlets.find((o) => o.id === r.outlet)?.name ?? s.outlet,
                }}
              />
            ))}
            {!recentReadings.length && (
              <p className="history-empty">
                No meter readings in this period. Record a reading and its
                payments to get started.
              </p>
            )}
          </div>
        </section>
      )}
      {manage && s.shifts.some((sh) => sh.status !== "approved") && (
        <section className="panel">
          <h2>Legacy records to complete</h2>
          <p>
            Finish and sign off historical reading sessions before posting new
            readings on their nozzles.
          </p>
          <Link className="secondary" href="/readings/legacy">
            Review historical sessions
          </Link>
        </section>
      )}
      {manage && unread.length > 0 && (
        <section className="panel" id="station-alerts">
          <h2>Station alerts</h2>
          {unread.map((a) => (
            <div className="record-card" key={a.id}>
              <p>{a.text}</p>
              {a.reading && (
                <Link className="primary" href={`/readings/${a.reading}`}>
                  Review mismatch →
                </Link>
              )}
              {user.outlet !== "all" && (
                <Form action="read-alert" back="/">
                  <input type="hidden" name="alert" value={a.id} />
                  <button className="secondary">Mark read</button>
                </Form>
              )}
            </div>
          ))}
        </section>
      )}
    </Shell>
  );
}

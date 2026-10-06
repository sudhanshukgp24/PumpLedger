import { pageData } from "@/lib/page-data";
import { rupees, dateTime, shiftTotals } from "@/lib/domain";
import { Shell, Notice, Form, Field, MoneyMetric } from "../components";
import { paginate } from "@/lib/pagination";
import HistoryPagination from "../history-pagination";
import { resolvePeriod, inPeriod } from "@/lib/reporting";
import { localDate } from "@/lib/domain";
import PeriodFilter from "../period-filter";
import SettlementReceipts from "./settlement-receipts";
export default async function Finance({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    saved?: string;
    settlementsPage?: string;
    expensesPage?: string;
    receiptsPage?: string;
    period?: string;
    from?: string;
    to?: string;
    status?: string;
    category?: string;
  }>;
}) {
  const { user, state: s } = await pageData([
    "owner",
    "supervisor",
    "accountant",
  ]);
  const query = await searchParams;
  const period = resolvePeriod(s, query, "30", localDate(), [
    ...s.readings.map((r) => r.businessDate),
    ...s.shifts.map((sh) => sh.businessDate ?? localDate(sh.startedAt)),
    ...s.expenses.map((e) => localDate(e.at)),
    ...s.settlements.map((x) => localDate(x.at)),
  ]);
  const expenses = s.expenses
      .filter((e) => !e.voided && inPeriod(localDate(e.at), period))
      .reduce((sum, e) => sum + e.amount, 0),
    revenue =
      s.shifts
        .filter((sh) =>
          inPeriod(sh.businessDate ?? localDate(sh.startedAt), period),
        )
        .reduce((sum, sh) => sum + shiftTotals(sh).sale, 0) +
      s.readings
        .filter((r) => inPeriod(r.businessDate, period))
        .reduce((sum, r) => sum + r.sale, 0);
  const matchedIds = new Set(s.settlements.flatMap((x) => x.collectionIds));
  const digital = [
    ...s.shifts.flatMap((sh) => sh.collections ?? []),
    ...s.readings
      .filter((r) => r.approval?.status !== "pending")
      .flatMap((r) => r.collections),
  ].filter(
    (c) => c.channel === "digital" && !c.voided && !matchedIds.has(c.id),
  );
  const settlements = paginate(
    s.settlements
      .filter(
        (x) =>
          inPeriod(localDate(x.at), period) &&
          (!query.status || x.status === query.status),
      )
      .slice()
      .reverse(),
    query.settlementsPage,
    15,
  );
  const expenseHistory = paginate(
    s.expenses
      .filter(
        (e) =>
          inPeriod(localDate(e.at), period) &&
          (!query.category || e.category === query.category),
      )
      .slice()
      .reverse(),
    query.expensesPage,
    15,
  );
  const receiptHistory = paginate(
    digital.filter((c) => inPeriod(localDate(c.at), period)),
    query.receiptsPage,
    15,
  );
  return (
    <Shell user={user} outlet={s.outlet} active="/finance">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">FINANCIAL RECORDS</span>
          <h1>Finance</h1>
          <p>Revenue, expenses and bank settlements.</p>
        </div>
      </div>
      <PeriodFilter period={period} path="/finance" query={query} />
      <div className="summary-strip">
        <div>
          <small>Period recorded sales</small>
          <MoneyMetric value={revenue} />
        </div>
        <div>
          <small>Period operating expenses</small>
          <MoneyMetric value={expenses} />
        </div>
        <div>
          <small>Current unmatched digital</small>
          <MoneyMetric value={digital.reduce((sum, c) => sum + c.amount, 0)} />
        </div>
        <div>
          <small>Matched bank net</small>
          <MoneyMetric
            value={s.settlements
              .filter(
                (x) =>
                  x.status === "matched" && inPeriod(localDate(x.at), period),
              )
              .reduce((sum, x) => sum + x.net, 0)}
          />
        </div>
      </div>
      <p className="muted">
        Revenue minus expenses is not profit: purchase costs and margins require
        complete cost records. Unmatched digital is the current balance across
        all dates; bank net and expenses follow the selected period.
      </p>
      {user.outlet !== "all" && (
        <details
          className="panel record-tools"
          open={s.expenses.length < 5 && s.settlements.length < 5}
        >
          <summary>Record expense, bank settlement or CSV import</summary>
          <div className="module-grid">
            <section className="panel">
              <h2>Record expense</h2>
              <Form action="expense" back="/finance">
                <Field label="Expense description" name="name" />
                <label>
                  Category
                  <select name="category">
                    <option>Utilities</option>
                    <option>Maintenance</option>
                    <option>Staff</option>
                    <option>Administration</option>
                    <option>Other</option>
                  </select>
                </label>
                <Field
                  label="Expense amount (₹)"
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                />
                <button className="primary">Save expense</button>
              </Form>
            </section>
            <section className="panel">
              <h2>Record settlement</h2>
              <Form action="settlement" back="/finance">
                <Field label="Settlement reference" name="reference" />
                <Field
                  label="Gross receipts (₹)"
                  name="gross"
                  type="number"
                  min="0"
                  step="0.01"
                />
                <Field
                  label="Provider fees (₹)"
                  name="fee"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={0}
                />
                <Field
                  label="Refunds (₹)"
                  name="refund"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={0}
                />
                <Field
                  label="Net bank credit (₹)"
                  name="net"
                  type="number"
                  min="0"
                  step="0.01"
                />
                <button className="primary">Record settlement</button>
              </Form>
            </section>
            <section className="panel">
              <h2>Import settlement CSV</h2>
              <Form action="settlement-import" back="/finance">
                <label>
                  CSV contents
                  <textarea
                    name="csv"
                    required
                    placeholder={
                      "reference,gross,fee,refund,net\nBANK-001,1000,10,0,990"
                    }
                  />
                </label>
                <button className="primary">Validate & import</button>
              </Form>
              <p className="muted">
                All rows import together or none. Duplicate references are
                rejected.
              </p>
            </section>
          </div>
        </details>
      )}
      <section className="panel">
        <h2>Settlement matching</h2>
        <details
          className="filter-drawer server-filters"
          open={!!(query.status || query.category)}
        >
          <summary>Filter settlement & expense history</summary>
          <form method="get" className="history-date-controls">
            <input type="hidden" name="period" value={period.preset} />
            <input type="hidden" name="from" value={period.from} />
            <input type="hidden" name="to" value={period.to} />
            <label>
              Settlement status
              <select name="status" defaultValue={query.status ?? ""}>
                <option value="">All settlements</option>
                <option value="unmatched">Awaiting match</option>
                <option value="matched">Matched</option>
              </select>
            </label>
            <label>
              Expense category
              <select name="category" defaultValue={query.category ?? ""}>
                <option value="">All categories</option>
                {[
                  "Utilities",
                  "Maintenance",
                  "Staff",
                  "Administration",
                  "Other",
                ].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <button className="secondary">Filter histories</button>
          </form>
        </details>
        <p className="muted">
          {settlements.total} settlements in this view · Gross and net remain
          separate.
        </p>
        {settlements.rows.map((x) => (
          <div className="record-card" key={x.id}>
            <h3>
              {x.reference} · {x.status}
            </h3>
            <p>
              Gross {rupees(x.gross)} − Fees {rupees(x.fee)} − Refunds{" "}
              {rupees(x.refund)} = Net {rupees(x.net)}
            </p>
            <small className="muted">
              {dateTime(x.at)} ·{" "}
              {s.outlets.find((o) => o.id === x.outlet)?.name ?? x.outlet}
            </small>
            {x.status === "matched" && user.outlet !== "all" && (
              <details className="record-tools" open={s.settlements.length < 5}>
                <summary>Return this settlement for review</summary>
                <Form action="unmatch-settlement" back="/finance">
                  <input type="hidden" name="settlement" value={x.id} />
                  <Field label="Reason to return settlement" name="reason" />
                  <button className="secondary">
                    Return settlement for review
                  </button>
                </Form>
              </details>
            )}
            {x.status === "unmatched" && user.outlet !== "all" && (
              <Form action="match-settlement" back="/finance">
                <input type="hidden" name="settlement" value={x.id} />
                <SettlementReceipts
                  receipts={digital.map((c) => ({
                    id: c.id,
                    reference: c.reference,
                    amount: c.amount,
                    at: c.at,
                  }))}
                  gross={x.gross}
                />
                <button className="secondary">Match receipts</button>
              </Form>
            )}
          </div>
        ))}
        {!settlements.total && (
          <p className="empty-cell">
            No settlements match this period and status.
          </p>
        )}
        <HistoryPagination
          pagination={settlements}
          path="/finance"
          parameter="settlementsPage"
          query={query}
        />
        <h3>Available digital receipts in period</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Gross</th>
                <th>Receipt ID</th>
              </tr>
            </thead>
            <tbody>
              {receiptHistory.rows.map((c) => (
                <tr key={c.id}>
                  <td>{c.reference}</td>
                  <td>{rupees(c.amount)}</td>
                  <td>
                    <code>{c.id}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <HistoryPagination
          pagination={receiptHistory}
          path="/finance"
          parameter="receiptsPage"
          query={query}
        />
      </section>
      <section className="panel">
        <h2>Expense history</h2>
        {expenseHistory.rows.map((e) => (
          <div className="record-card" key={e.id}>
            <strong>
              {e.name} · {rupees(e.amount)} {e.voided ? "· Voided" : ""}
            </strong>
            <p>
              {e.category} · {dateTime(e.at)} ·{" "}
              {s.outlets.find((o) => o.id === e.outlet)?.name ?? e.outlet}
            </p>
            {!e.voided && user.outlet !== "all" && (
              <details className="record-tools" open={s.expenses.length < 5}>
                <summary>Void this expense</summary>
                <Form action="void-expense" back="/finance">
                  <input type="hidden" name="expense" value={e.id} />
                  <Field label="Expense void reason" name="reason" />
                  <button className="secondary">Void expense</button>
                </Form>
              </details>
            )}
          </div>
        ))}
        {!expenseHistory.total && (
          <p className="empty-cell">
            No expenses match this period and category.
          </p>
        )}
        <HistoryPagination
          pagination={expenseHistory}
          path="/finance"
          parameter="expensesPage"
          query={query}
        />
      </section>
    </Shell>
  );
}

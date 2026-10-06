import { pageData } from "@/lib/page-data";
import { accountBalance, rupees, dateTime } from "@/lib/domain";
import { Shell, Notice, Form, Field, MoneyMetric } from "../components";
import { customerAging } from "@/lib/reporting";
import { paginate } from "@/lib/pagination";
import HistoryPagination from "../history-pagination";
export default async function Customers({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  const { user, state: s } = await pageData([
    "owner",
    "supervisor",
    "accountant",
  ]);
  const query = await searchParams;
  const customers = s.customers.filter(
    (c) => user.outlet === "all" || c.outlets.includes(user.outlet ?? "main"),
  );
  const aging = new Map(customers.map((c) => [c.id, customerAging(s, c)]));
  return (
    <Shell user={user} outlet={s.outlet} active="/customers">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">CUSTOMER ACCOUNTS</span>
          <h1>Customer accounts</h1>
          <p>Balances, receipts and credit sales.</p>
        </div>
      </div>
      <div className="summary-strip">
        <div>
          <small>Current postpaid debt</small>
          <MoneyMetric
            value={customers
              .filter((c) => c.model === "postpaid")
              .reduce((n, c) => n + Math.max(0, accountBalance(s, c).debt), 0)}
          />
        </div>
        <div>
          <small>Estimated overdue</small>
          <MoneyMetric
            value={[...aging.values()].reduce((n, a) => n + a.overdue, 0)}
          />
        </div>
        <div>
          <small>Prepaid advances</small>
          <MoneyMetric
            value={customers
              .filter((c) => c.model === "prepaid")
              .reduce((n, c) => n + accountBalance(s, c).balance, 0)}
          />
        </div>
        <div>
          <small>Active accounts</small>
          <strong>{customers.filter((c) => c.active).length}</strong>
        </div>
      </div>
      <p className="muted">
        Current whole-account balances include all participating pumps. Overdue
        uses estimated FIFO allocation of receipts and reversals against account
        debits; it is independent of a sales period.
      </p>
      {user.outlet !== "all" && (
        <details className="panel record-tools" open={customers.length < 3}>
          <summary>Create customer account</summary>
          <Form action="customer" back="/customers">
            <Field label="Customer / business name" name="name" />
            <label>
              Funding model
              <select name="model">
                <option value="postpaid">Postpaid credit</option>
                <option value="prepaid">Prepaid advance</option>
              </select>
            </label>
            <Field
              label="Postpaid credit limit (₹)"
              name="limit"
              type="number"
              min="0"
              step="0.01"
              defaultValue={0}
            />
            <Field
              label="Low available balance alert (₹)"
              name="threshold"
              type="number"
              min="0"
              step="0.01"
              defaultValue={0}
            />
            <Field
              label="Invoice due in days"
              name="dueDays"
              type="number"
              min="0"
              step="1"
              defaultValue={30}
            />
            <button className="primary">Create account</button>
          </Form>
        </details>
      )}
      <div className="module-grid">
        {customers.map((c) => {
          const b = accountBalance(s, c);
          const events = s.creditEvents.filter((e) => e.customer === c.id);
          const parameter = `ledger-${c.id}`;
          const ledgerHistory = paginate(
            events.slice().reverse(),
            query[parameter],
            20,
          );
          return (
            <section className="panel" key={c.id}>
              <span className="badge neutral">
                {c.model} · {c.active ? "Active" : "Inactive"}
              </span>
              <h2>{c.name}</h2>
              <div className="inline-metrics">
                <div>
                  <small>
                    {c.model === "prepaid"
                      ? "Advance balance"
                      : "Outstanding debt"}
                  </small>
                  <strong>
                    {rupees(c.model === "prepaid" ? b.balance : b.debt)}
                  </strong>
                </div>
                <div>
                  <small>Available to authorize</small>
                  <strong>{rupees(b.available)}</strong>
                </div>
              </div>
              {!!aging.get(c.id)?.overdue && (
                <p className="status-warning">
                  {rupees(aging.get(c.id)!.overdue)} estimated overdue · Oldest
                  due {aging.get(c.id)!.oldestDue}
                </p>
              )}
              {b.available < c.threshold && (
                <div className="notice error">
                  Available balance is below the configured threshold.
                </div>
              )}
              <a
                className="secondary"
                href={`/api/export?format=statement&customer=${c.id}`}
              >
                Download statement CSV
              </a>
              {user.outlet !== "all" && (
                <>
                  <details className="record-tools" open={customers.length < 3}>
                    <summary>Record customer payment</summary>
                    <Form action="customer-payment" back="/customers">
                      <input type="hidden" name="customer" value={c.id} />
                      <Field
                        label="Payment received (₹)"
                        name="amount"
                        type="number"
                        min="0.01"
                        step="0.01"
                      />
                      <Field label="Payment reference" name="reference" />
                      <button className="primary">Record receipt</button>
                    </Form>
                  </details>
                  <details>
                    <summary>Account controls & discounts</summary>
                    <Form action="customer-settings" back="/customers">
                      <input type="hidden" name="customer" value={c.id} />
                      <label>
                        Account state
                        <select
                          name="active"
                          defaultValue={c.active ? "yes" : "no"}
                        >
                          <option value="yes">Active</option>
                          <option value="no">Inactive</option>
                        </select>
                      </label>
                      <Field
                        label="Credit limit (₹)"
                        name="limit"
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue={c.limit / 100}
                      />
                      <Field
                        label="Alert threshold (₹)"
                        name="threshold"
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue={c.threshold / 100}
                      />
                      <label>
                        Discount mode
                        <select name="mode" defaultValue={c.discount.mode}>
                          <option value="none">None</option>
                          <option value="percent">Percentage</option>
                          <option value="flat">Flat ₹ per fueling</option>
                          <option value="unit">₹ per unit</option>
                        </select>
                      </label>
                      <Field
                        label="Discount value"
                        name="value"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue={c.discount.value}
                      />
                      <button className="secondary">
                        Save account controls
                      </button>
                    </Form>
                    {c.model === "prepaid" && (
                      <Form action="customer-refund" back="/customers">
                        <input type="hidden" name="customer" value={c.id} />
                        <Field
                          label="Advance refund (₹)"
                          name="amount"
                          type="number"
                          min="0.01"
                          step="0.01"
                        />
                        <Field
                          label="Refund reason / reference"
                          name="reference"
                        />
                        <button className="secondary">Record refund</button>
                      </Form>
                    )}
                    {user.role === "owner" && (
                      <Form action="customer-outlet" back="/customers">
                        <input type="hidden" name="customer" value={c.id} />
                        <label>
                          Participating pump
                          <select name="outletId">
                            {s.outlets.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button className="secondary">
                          Add pump participation
                        </button>
                      </Form>
                    )}
                  </details>
                </>
              )}
              <details open={!!query[parameter]}>
                <summary>Account ledger ({events.length})</summary>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Activity</th>
                        <th>Debit / credit</th>
                        <th>Reference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledgerHistory.rows.map((e) => (
                        <tr key={e.id}>
                          <td>{dateTime(e.at)}</td>
                          <td>{e.kind}</td>
                          <td>{rupees(e.amount)}</td>
                          <td>{e.reference}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <HistoryPagination
                  pagination={ledgerHistory}
                  path="/customers"
                  parameter={parameter}
                  query={query}
                />
              </details>
            </section>
          );
        })}
      </div>
      {!customers.length && (
        <section className="panel empty">
          Create your first fleet or business account to get started.
        </section>
      )}
    </Shell>
  );
}

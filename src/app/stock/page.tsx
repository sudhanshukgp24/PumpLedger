import { Truck, ChevronDown } from "lucide-react";
import { ShortDate } from "../record-preview";
import { redirect } from "next/navigation";
import { staffUser } from "@/lib/auth";
import { readState } from "@/lib/store";
import { bookStock, quantity } from "@/lib/domain";
import { Shell, Notice, Form, Field } from "../components";
import { paginate } from "@/lib/pagination";
import HistoryPagination from "../history-pagination";
import { stockCover, resolvePeriod, inPeriod } from "@/lib/reporting";
import { localDate } from "@/lib/domain";
import PeriodFilter from "../period-filter";
export default async function Stock({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  const user = await staffUser();
  if (!["owner", "supervisor", "accountant"].includes(user.role)) redirect("/");
  const s = readState(user.tenant, user.outlet);
  const query = await searchParams;
  const period = resolvePeriod(
    s,
    query,
    "all",
    localDate(),
    s.receipts.map((r) => localDate(r.at)),
  );
  const deliveries = paginate(
    s.receipts
      .filter((r) => inPeriod(localDate(r.at), period))
      .slice()
      .reverse(),
    query.deliveriesPage,
    15,
  );
  return (
    <Shell user={user} outlet={s.outlet} active="/stock">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">INVENTORY CONTROL</span>
          <h1>Tank stock</h1>
          <p>Book stock and physical observations.</p>
        </div>
      </div>
      <p className="muted">
        Current stock includes all recorded movements. Physical observations
        compare with the book position captured at the same time; later sales do
        not change that variance.
      </p>
      <div className="stock-grid">
        {s.tanks.map((t) => {
          const stock = bookStock(s, t.id);
          const dailyUse = stockCover(s, t.id);
          const observation = s.measurements
            .filter((m) => m.tank === t.id)
            .at(-1);
          const parameter = `measurements-${t.id}`;
          const measurements = paginate(
            s.measurements
              .filter((m) => m.tank === t.id)
              .slice()
              .reverse(),
            query[parameter],
            5,
          );
          return (
            <section className="panel" key={t.id}>
              <span className="fuel-label">
                {s.products.find((p) => p.id === t.product)?.name}
              </span>
              <h2>{t.name}</h2>
              {user.outlet === "all" && (
                <small className="muted">
                  {s.outlets.find((o) => o.id === t.outlet)?.name}
                </small>
              )}
              <div className="big-number">
                {quantity(stock)} <small>L</small>
              </div>
              <p className="muted">
                Book position · {quantity(t.capacity)} L capacity
              </p>
              <p
                className={`stock-cover ${dailyUse > 0 && stock / dailyUse < 2 ? "status-warning" : ""}`}
              >
                {dailyUse > 0
                  ? `${(stock / dailyUse).toFixed(1)} days estimated cover`
                  : "No recent outflow to estimate cover"}
                <small>
                  Based on {quantity(dailyUse)} L/day over the last 7 completed
                  days.
                </small>
              </p>
              <div className="progress">
                <span
                  style={{
                    width: `${Math.max(0, Math.min(100, (stock / t.capacity) * 100))}%`,
                  }}
                />
              </div>
              {stock <= (t.reserve ?? 1000) && (
                <p className="status-warning">
                  Below {quantity(t.reserve ?? 1000)} L reserve · Review
                  delivery
                </p>
              )}
              <div className="measurement">
                <strong>Latest physical observation</strong>
                <p>
                  {t.measured === null
                    ? "Not recorded"
                    : `${quantity(t.measured)} L`}
                </p>
                <small>
                  {t.measuredAt
                    ? new Date(t.measuredAt).toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })
                    : "Record a measurement before drawing conclusions."}
                </small>
                {observation && (
                  <small>
                    Observation variance{" "}
                    {quantity(observation.volume - observation.book)} L ·
                    Captured book {quantity(observation.book)} L
                  </small>
                )}
              </div>
              {user.role !== "accountant" && user.outlet !== "all" && (
                <details
                  className="record-tools tank-entry"
                  open={s.receipts.length < 5 && s.measurements.length < 5}
                >
                  <summary>Add delivery or stock observation</summary>
                  <h3>Add delivery</h3>
                  <Form action="delivery" back="/stock">
                    <input type="hidden" name="tank" value={t.id} />
                    <Field
                      label="Received quantity (L)"
                      name="quantity"
                      type="number"
                      step="0.001"
                      min="0"
                    />
                    <Field
                      label="Invoiced quantity (L)"
                      name="invoiceQuantity"
                      type="number"
                      min="0"
                      step="0.001"
                      required={false}
                    />
                    <Field label="Supplier" name="supplier" required={false} />
                    <Field
                      label="Invoice / delivery reference"
                      name="reference"
                    />
                    <button className="primary">Record delivery</button>
                  </Form>
                  <h3>Record physical observation</h3>
                  <Form action="measurement" back="/stock">
                    <input type="hidden" name="tank" value={t.id} />
                    <label>
                      Measurement method
                      <select name="method">
                        <option value="volume">Measured volume</option>
                        <option value="dip">Calibrated dip</option>
                      </select>
                    </label>
                    <Field
                      label="Dip height (cm, if dip selected)"
                      name="height"
                      type="number"
                      min="0"
                      step="0.001"
                      required={false}
                    />
                    <Field
                      label="Measured volume (L, if direct volume selected)"
                      name="quantity"
                      required={false}
                      type="number"
                      step="0.001"
                      min="0"
                    />
                    <button className="secondary">Save measurement</button>
                  </Form>
                </details>
              )}
              <details
                className="stock-observations"
                open={
                  (measurements.total > 0 && measurements.total <= 5) ||
                  !!query[parameter]
                }
              >
                <summary>Observation history ({measurements.total})</summary>
                {measurements.rows.map((m) => (
                  <div className="config-row" key={m.id}>
                    <span>
                      {new Date(m.at).toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })}{" "}
                      · {m.source}
                    </span>
                    <strong>
                      {quantity(m.volume)} L · variance{" "}
                      {quantity(m.volume - m.book)} L
                    </strong>
                  </div>
                ))}
                <HistoryPagination
                  pagination={measurements}
                  path="/stock"
                  parameter={parameter}
                  query={query}
                />
              </details>
            </section>
          );
        })}
        {!s.tanks.length && (
          <section className="panel empty">
            <p>Add tanks in Station setup first.</p>
          </section>
        )}
      </div>
      <section className="panel">
        <h2>Delivery history</h2>
        <PeriodFilter period={period} path="/stock" />
        <div
          className="activity-list delivery-list"
          aria-label="Delivery history"
        >
          {deliveries.rows.map((r, index) => (
            <div key={r.id}>
              {(index === 0 ||
                localDate(deliveries.rows[index - 1].at) !==
                  localDate(r.at)) && (
                <h3 className="activity-day">
                  <ShortDate at={r.at} />
                </h3>
              )}
              <details className="delivery-card">
                <summary>
                  <span className="activity-icon" aria-hidden="true">
                    <Truck size={20} />
                  </span>
                  <span className="activity-identity">
                    <strong>
                      {s.tanks.find((t) => t.id === r.tank)?.name ?? "Tank"}
                    </strong>
                    <small>
                      <ShortDate at={r.at} time /> IST ·{" "}
                      {r.supplier || "Fuel delivery"}
                    </small>
                  </span>
                  <span className="activity-value">
                    <strong>
                      {quantity(r.quantity)} <small>L</small>
                    </strong>
                    <small>Received</small>
                  </span>
                  <ChevronDown size={16} />
                </summary>
                <div className="activity-detail-body">
                  <dl className="record-facts">
                    <div>
                      <dt>Delivery reference</dt>
                      <dd>{r.reference}</dd>
                    </div>
                    <div>
                      <dt>Supplier</dt>
                      <dd>{r.supplier || "Not recorded"}</dd>
                    </div>
                    <div>
                      <dt>Invoiced quantity</dt>
                      <dd>
                        {r.invoiceQuantity == null
                          ? "Not recorded"
                          : `${quantity(r.invoiceQuantity)} L`}
                      </dd>
                    </div>
                  </dl>
                </div>
              </details>
            </div>
          ))}
          {!deliveries.rows.length && (
            <p className="history-empty">
              No deliveries in this period. Choose a different period or record
              a delivery on a tank above.
            </p>
          )}
        </div>
        <HistoryPagination
          pagination={deliveries}
          path="/stock"
          parameter="deliveriesPage"
          query={query}
        />
      </section>
    </Shell>
  );
}

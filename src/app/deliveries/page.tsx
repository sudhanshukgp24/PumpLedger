import { pageData } from "@/lib/page-data";
import { bowserStock, quantity, dateTime } from "@/lib/domain";
import { Shell, Notice, Form, Field } from "../components";
export default async function Deliveries({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { user, state: s } = await pageData(["owner", "supervisor"]);
  return (
    <Shell user={user} outlet={s.outlet} active="/deliveries">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">FUEL DELIVERY OPERATIONS</span>
          <h1>Fuel deliveries</h1>
          <p>Bowser stock and customer orders.</p>
        </div>
      </div>
      {user.outlet !== "all" && (
        <div className="module-grid">
          <section className="panel">
            <h2>Create bowser</h2>
            <Form action="bowser" back="/deliveries">
              <Field label="Bowser / tanker name" name="name" />
              <label>
                Fuel product
                <select name="product">
                  {s.products
                    .filter((p) => p.unit === "L")
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </label>
              <Field
                label="Bowser capacity (L)"
                name="capacity"
                type="number"
                min="0.001"
                step="0.001"
              />
              <button className="primary">Add bowser</button>
            </Form>
          </section>
          <section className="panel">
            <h2>Load from tank</h2>
            <Form action="transfer" back="/deliveries">
              <label>
                Source tank
                <select name="tank">
                  {s.tanks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Destination bowser
                <select name="bowser">
                  {s.bowsers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                label="Transfer quantity (L)"
                name="quantity"
                type="number"
                min="0.001"
                step="0.001"
              />
              <button className="primary">Record internal transfer</button>
            </Form>
          </section>
          <section className="panel">
            <h2>Schedule customer delivery</h2>
            <Form action="order" back="/deliveries">
              <label>
                Customer
                <select name="customer">
                  {s.customers
                    .filter(
                      (c) =>
                        c.active && c.outlets.includes(user.outlet ?? "main"),
                    )
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Bowser
                <select name="bowser">
                  {s.bowsers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                label="Delivery quantity (L)"
                name="quantity"
                type="number"
                min="0.001"
                step="0.001"
              />
              <Field
                label="Delivery price (₹/L)"
                name="price"
                type="number"
                min="0.01"
                step="0.01"
              />
              <Field label="Delivery address" name="address" />
              <Field label="Assigned driver" name="driver" />
              <button className="primary">Schedule delivery</button>
            </Form>
          </section>
        </div>
      )}
      <section className="panel">
        <h2>Bowser inventory</h2>
        {s.bowsers.map((b) => (
          <div className="config-row" key={b.id}>
            <strong>{b.name}</strong>
            <span>
              {quantity(bowserStock(s, b.id))} / {quantity(b.capacity)} L
            </span>
          </div>
        ))}
      </section>
      <section className="panel">
        <h2>Delivery orders</h2>
        {s.orders
          .slice()
          .reverse()
          .map((order) => (
            <div className="record-card" key={order.id}>
              <h3>
                {s.customers.find((c) => c.id === order.customer)?.name} ·{" "}
                {quantity(order.quantity)} L
              </h3>
              <p>
                {order.address} · Driver {order.driver} · {order.status}
              </p>
              {order.proof && (
                <p>
                  Customer acknowledgement: {order.proof} ·{" "}
                  {order.deliveredAt && dateTime(order.deliveredAt)}
                </p>
              )}
              {order.status === "scheduled" && user.outlet !== "all" && (
                <>
                  <Form action="deliver-order" back="/deliveries">
                    <input type="hidden" name="order" value={order.id} />
                    <Field
                      label="Customer delivery acknowledgement"
                      name="proof"
                    />
                    <button className="primary">
                      Confirm delivered & invoice
                    </button>
                  </Form>
                  <Form action="cancel-order" back="/deliveries">
                    <input type="hidden" name="order" value={order.id} />
                    <button className="secondary">Cancel order</button>
                  </Form>
                </>
              )}
            </div>
          ))}
      </section>
    </Shell>
  );
}

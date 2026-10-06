import FleetIdentities from "../fleet-identities";
import { pageData } from "@/lib/page-data";
import { accountBalance, rupees, dateTime } from "@/lib/domain";
import { Shell, Notice, Form, Field } from "../components";
import QR from "../qr";
export default async function Portal({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { user, state: s } = await pageData(["fleet"]);
  const c = s.customers.find((c) => c.id === user.customerId);
  if (!c)
    return (
      <Shell user={user} outlet={s.outlet} active="/portal">
        <p className="notice error">
          Your customer account link is unavailable. Contact the station owner.
        </p>
      </Shell>
    );
  const b = accountBalance(s, c),
    events = s.creditEvents.filter((e) => e.customer === c.id);
  return (
    <Shell user={user} outlet={s.outlet} active="/portal">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">FLEET CUSTOMER PORTAL</span>
          <h1>{c.name}</h1>
          <p>Account balance and fleet access.</p>
        </div>
      </div>
      <div className="summary-strip">
        <div>
          <small>
            {c.model === "prepaid" ? "Advance balance" : "Outstanding"}
          </small>
          <strong>{rupees(c.model === "prepaid" ? b.balance : b.debt)}</strong>
        </div>
        <div>
          <small>Available for fueling</small>
          <strong>{rupees(b.available)}</strong>
        </div>
        <div>
          <small>Reserved authorizations</small>
          <strong>{rupees(b.reserved)}</strong>
        </div>
        <div>
          <small>Funding model</small>
          <strong>{c.model}</strong>
        </div>
      </div>
      {b.available < c.threshold && (
        <div className="notice error">
          Low available balance. Contact your station to arrange a payment.
        </div>
      )}
      <section className="panel">
        <h2>Fleet vehicles & drivers</h2>
        <div className="module-grid">
          <Form action="vehicle" back="/portal">
            <input type="hidden" name="customer" value={c.id} />
            <Field label="Vehicle registration" name="registration" />
            <button className="primary">Add vehicle</button>
          </Form>
          <Form action="driver" back="/portal">
            <input type="hidden" name="customer" value={c.id} />
            <Field label="Driver name" name="name" />
            <button className="primary">Add driver</button>
          </Form>
        </div>
        <FleetIdentities state={s} customer={c.id} back="/portal" />
        <Form action="credential" back="/portal">
          <input type="hidden" name="customer" value={c.id} />
          <label>
            Vehicle
            <select name="vehicle">
              {s.vehicles
                .filter((v) => v.customer === c.id && v.active)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Driver
            <select name="driver">
              {s.drivers
                .filter((d) => d.customer === c.id && d.active)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </select>
          </label>
          <button className="primary">Issue driver QR</button>
        </Form>
        {s.credentials
          .filter((q) => q.customer === c.id)
          .map((q) => (
            <div className="record-card" key={q.id}>
              <h3>
                {s.vehicles.find((v) => v.id === q.vehicle)?.registration} ·{" "}
                {s.drivers.find((d) => d.id === q.driver)?.name}
              </h3>
              {q.active ? (
                <>
                  <QR token={q.token} label="Your fleet QR" />
                  <Form action="revoke-credential" back="/portal">
                    <input type="hidden" name="credential" value={q.id} />
                    <button className="secondary">Revoke QR</button>
                  </Form>
                </>
              ) : (
                <p>Revoked</p>
              )}
            </div>
          ))}
      </section>
      <section className="panel">
        <h2>Account statement</h2>
        <a
          className="secondary"
          href={`/api/export?format=statement&customer=${c.id}`}
        >
          Download statement
        </a>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Activity</th>
                <th>Amount</th>
                <th>Reference</th>
              </tr>
            </thead>
            <tbody>
              {events
                .slice()
                .reverse()
                .map((e) => (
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
      </section>
    </Shell>
  );
}

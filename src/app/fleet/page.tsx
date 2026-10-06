import AccountWorkspace from "../account-workspace";
import FleetIdentities from "../fleet-identities";
import { pageData } from "@/lib/page-data";
import { rupees, dateTime } from "@/lib/domain";
import { Shell, Notice, Form, Field } from "../components";
import QR from "../qr";
export default async function Fleet({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const {
    user,
    state: s,
    team,
  } = await pageData(["owner", "supervisor", "operator"]);
  const customers = s.customers.filter((c) =>
    c.outlets.includes(user.outlet ?? "main"),
  );
  const sh = s.shifts.find(
    (sh) =>
      sh.status === "open" &&
      (user.role !== "operator" ||
        sh.lines.some((l) => l.operator === user.id)),
  );
  return (
    <Shell user={user} outlet={s.outlet} active="/fleet">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">AUTHORIZED FLEET FUELING</span>
          <h1>Fleet fueling</h1>
          <p>Fleet identities and fueling authorizations.</p>
        </div>
      </div>
      <section className="panel">
        <h2>Authorize fueling</h2>
        {user.outlet !== "all" && s.nozzles.length ? (
          <Form action="reserve" back="/fleet">
            {sh && <input type="hidden" name="shift" value={sh.id} />}
            {!sh && (
              <label>
                Fuel nozzle
                <select name="nozzle" required>
                  {s.nozzles.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} ·{" "}
                      {s.products.find((p) => p.id === n.product)?.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Field label="Scan / paste fleet identity token" name="token" />
            <label>
              Fuel product
              <select name="product">
                {s.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {sh && (
              <label>
                Operator
                <select name="operator">
                  {[...new Set(sh.lines.map((l) => l.operator))]
                    .filter((id) => user.role !== "operator" || id === user.id)
                    .map((id) => (
                      <option key={id} value={id}>
                        {team.find((u) => u.id === id)?.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <Field
              label="Maximum authorized amount (₹)"
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
            />
            <button className="primary">Reserve authorization</button>
          </Form>
        ) : (
          <p className="notice error">
            Select a station with configured nozzles before authorizing fueling.
          </p>
        )}
      </section>
      <section className="panel">
        <h2>Fueling authorizations</h2>
        {!s.reservations.some(
          (r) =>
            r.outlet === user.outlet &&
            (user.role !== "operator" || r.operator === user.id),
        ) && (
          <p className="muted">
            No authorizations yet. Reserve an amount above before fueling a
            fleet vehicle.
          </p>
        )}
        {s.reservations
          .filter(
            (r) =>
              r.outlet === user.outlet &&
              (user.role !== "operator" || r.operator === user.id),
          )
          .slice()
          .reverse()
          .map((r) => (
            <div className="record-card" key={r.id}>
              <h3>
                {s.customers.find((c) => c.id === r.customer)?.name} ·{" "}
                {rupees(r.amount)}
              </h3>
              <p>
                {r.status} · Expires {dateTime(r.expires)}
              </p>
              {r.status === "reserved" && (
                <>
                  <Form action="commit" back="/fleet">
                    <input type="hidden" name="reservation" value={r.id} />
                    <Field
                      label="Actual fuel quantity"
                      name="quantity"
                      type="number"
                      min="0.001"
                      step="0.001"
                    />
                    <button className="primary">Confirm fueling once</button>
                  </Form>
                  <Form action="cancel-reservation" back="/fleet">
                    <input type="hidden" name="reservation" value={r.id} />
                    <button className="secondary">Cancel authorization</button>
                  </Form>
                </>
              )}
            </div>
          ))}
      </section>
      {user.role !== "operator" && (
        <AccountWorkspace
          accounts={customers.map((c) => ({
            id: c.id,
            name: c.name,
            vehicles: s.vehicles.filter((v) => v.customer === c.id).length,
            drivers: s.drivers.filter((d) => d.customer === c.id).length,
          }))}
        >
          {customers.map((c) => (
            <section className="panel" key={c.id}>
              <h2>{c.name} · Fleet identity</h2>
              <div className="fleet-add-actions">
                <details className="record-tools">
                  <summary>+ Add vehicle</summary>
                  <Form action="vehicle" back="/fleet">
                    <input type="hidden" name="customer" value={c.id} />
                    <Field label="Vehicle registration" name="registration" />
                    <label>
                      Permitted fuel
                      <select name="fuel">
                        <option value="">Any fuel</option>
                        {s.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="secondary">Add vehicle</button>
                  </Form>
                </details>
                <details className="record-tools">
                  <summary>+ Add driver</summary>
                  <Form action="driver" back="/fleet">
                    <input type="hidden" name="customer" value={c.id} />
                    <Field label="Driver name" name="name" />
                    <button className="secondary">Add driver</button>
                  </Form>
                </details>
              </div>
              <FleetIdentities state={s} customer={c.id} back="/fleet" />
              <details className="record-tools">
                <summary>Issue fleet QR</summary>
                <Form action="credential" back="/fleet">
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
                  <button className="primary">Issue fleet QR</button>
                </Form>
              </details>
              {s.credentials
                .filter((q) => q.customer === c.id)
                .map((q) => (
                  <div className="record-card" key={q.id}>
                    <h3>
                      {s.vehicles.find((v) => v.id === q.vehicle)?.registration}{" "}
                      · {s.drivers.find((d) => d.id === q.driver)?.name}
                    </h3>
                    {q.active ? (
                      <>
                        <QR token={q.token} label="Fleet identity QR" />
                        <Form action="revoke-credential" back="/fleet">
                          <input type="hidden" name="credential" value={q.id} />
                          <button className="secondary">
                            Revoke credential
                          </button>
                        </Form>
                      </>
                    ) : (
                      <p>Credential revoked</p>
                    )}
                  </div>
                ))}
            </section>
          ))}
        </AccountWorkspace>
      )}
    </Shell>
  );
}

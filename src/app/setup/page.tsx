import AccessForm from "../access-form";
import { redirect } from "next/navigation";
import { staffUser } from "@/lib/auth";
import { readState, users } from "@/lib/store";
import { Shell, Notice, Form, Field } from "../components";
import { stationUsage } from "@/lib/stations";
import { switchOutlet } from "../actions";
function Details({
  pump,
}: {
  pump?: ReturnType<typeof readState>["outlets"][number];
}) {
  return (
    <>
      <Field
        label="Address"
        name="address"
        defaultValue={pump?.address}
        required={false}
      />
      <Field
        label="City"
        name="city"
        defaultValue={pump?.city}
        required={false}
      />
      <Field
        label="State"
        name="state"
        defaultValue={pump?.state}
        required={false}
      />
      <Field
        label="Pincode"
        name="pincode"
        defaultValue={pump?.pincode}
        required={false}
      />
      <Field
        label="OMC / brand"
        name="omc"
        defaultValue={pump?.omc}
        required={false}
      />
      <Field
        label="GSTIN"
        name="gstin"
        defaultValue={pump?.gstin}
        required={false}
      />
      <Field
        label="Contact phone"
        name="phone"
        defaultValue={pump?.phone}
        required={false}
      />
    </>
  );
}
export default async function Setup({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const user = await staffUser();
  if (user.role !== "owner") redirect("/");
  const org = readState(user.tenant),
    s = readState(user.tenant, user.outlet),
    pump = org.outlets.find((o) => o.id === user.outlet);
  return (
    <Shell
      user={user}
      outlet={user.outlet === "all" ? "All pumps" : s.outlet}
      active="/setup"
    >
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR PETROL PUMPS</span>
          <h1>Station setup</h1>
          <p>Station details, equipment and access.</p>
        </div>
      </div>
      <section className="panel">
        <h2>My pumps ({org.outlets.length})</h2>
        <div className="pump-grid">
          {org.outlets.map((o) => (
            <article
              className={`pump-card ${o.id === user.outlet ? "selected" : ""}`}
              key={o.id}
            >
              <span className="eyebrow">{o.omc || "FUEL STATION"}</span>
              {o.active === false && (
                <span className="badge neutral">Archived</span>
              )}
              <h3>{o.name}</h3>
              <p className="muted">
                {[o.address, o.city, o.state, o.pincode]
                  .filter(Boolean)
                  .join(", ") || "Location details not entered"}
              </p>
              <small>
                {o.gstin && `GSTIN: ${o.gstin}`} {o.phone}
              </small>
              <p>
                {org.nozzles.filter((n) => n.outlet === o.id).length} nozzles ·{" "}
                {org.tanks.filter((t) => t.outlet === o.id).length} tanks
              </p>
              <form action={switchOutlet}>
                <input type="hidden" name="outlet" value={o.id} />
                <button className="secondary">
                  {o.id === user.outlet ? "Selected pump" : "Manage this pump"}
                </button>
                <button className="secondary" name="back" value="/setup">
                  Edit station
                </button>
              </form>
              <details>
                <summary>Station actions</summary>
                {o.active !== false &&
                  org.outlets.filter((s) => s.active !== false).length <= 1 && (
                    <p className="muted">
                      Keep one active station in your workspace. Add another
                      before archiving or deleting this station.
                    </p>
                  )}
                <p className="muted">
                  Edit details, archive and restore this station. Permanent
                  deletion is available only for an empty station. Its name must
                  be entered to confirm.
                </p>
                {o.active === false ? (
                  <>
                    <p>{o.archiveReason}</p>
                    <Form action="restore-outlet" back="/setup">
                      <input type="hidden" name="station" value={o.id} />
                      <button className="secondary">Restore station</button>
                    </Form>
                  </>
                ) : (
                  <Form action="archive-outlet" back="/setup">
                    <input type="hidden" name="station" value={o.id} />
                    <input
                      type="hidden"
                      name="revision"
                      value={o.revision ?? 0}
                    />
                    <Field
                      label="Station name to confirm archive"
                      name="confirmName"
                    />
                    <Field label="Archive reason" name="reason" />
                    <button
                      className="secondary"
                      disabled={
                        org.outlets.filter((s) => s.active !== false).length <=
                        1
                      }
                    >
                      Archive station
                    </button>
                  </Form>
                )}
                {stationUsage(org, o.id).equipment +
                  stationUsage(org, o.id).history ===
                  0 && (
                  <Form action="delete-outlet" back="/setup">
                    <input type="hidden" name="station" value={o.id} />
                    <input
                      type="hidden"
                      name="revision"
                      value={o.revision ?? 0}
                    />
                    <Field
                      label="Station name to confirm deletion"
                      name="confirmName"
                    />
                    <button
                      className="secondary"
                      disabled={
                        o.active !== false &&
                        org.outlets.filter((s) => s.active !== false).length <=
                          1
                      }
                    >
                      Delete empty station
                    </button>
                  </Form>
                )}
              </details>
            </article>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2>Add a new pump</h2>
        <p className="muted">
          Each pump is saved as a separate record. Organization-wide access is
          available to the owner.
        </p>
        <Form action="add-outlet" back="/setup">
          <Field label="New pump name" name="name" />
          <Details />
          <button className="primary">Add pump</button>
        </Form>
      </section>
      {pump ? (
        <>
          <section className="panel">
            <h2>Edit {pump.name}</h2>
            <Form action="configure" back="/setup">
              <input type="hidden" name="station" value={pump.id} />
              <input type="hidden" name="revision" value={pump.revision ?? 0} />
              <Field
                label="Organization name"
                name="name"
                defaultValue={org.name}
              />
              <Field
                label="Selected pump name"
                name="outlet"
                defaultValue={pump.name}
              />
              <Details pump={pump} />
              <button className="primary">Save pump details</button>
            </Form>
          </section>
          {pump.active === false ? (
            <section className="panel">
              <p>
                This station is archived. Historical records remain available in
                Reports. Restore it to change equipment or record activity.
              </p>
            </section>
          ) : (
            <div className="module-grid">
              <section className="panel">
                <h2>Fuel products & prices</h2>
                {s.products.map((p) => (
                  <div className="record-card" key={p.id}>
                    <strong>
                      {p.name} · ₹{p.price}/{p.unit}
                    </strong>
                    <Form action="price" back="/setup">
                      <input type="hidden" name="product" value={p.id} />
                      <Field
                        label="New price (₹/unit)"
                        name="price"
                        type="number"
                        step="0.01"
                        min="0.01"
                      />
                      <button className="secondary">Update price</button>
                    </Form>
                  </div>
                ))}
                <Form action="product" back="/setup">
                  <Field label="Product name" name="name" />
                  <Field
                    label="Retail price (₹/unit)"
                    name="price"
                    type="number"
                    step="0.01"
                    min="0.01"
                  />
                  <label>
                    Unit
                    <select name="unit">
                      <option value="L">Litres</option>
                      <option value="kg">Kilograms (CNG)</option>
                    </select>
                  </label>
                  <button className="primary">Add product</button>
                </Form>
              </section>
              <section className="panel">
                <h2>Storage tanks & calibration</h2>
                {s.tanks.map((t) => (
                  <div className="record-card" key={t.id}>
                    <h3>
                      {t.name} · {t.capacity} L
                    </h3>
                    <Form action="calibration" back="/setup">
                      <input type="hidden" name="tank" value={t.id} />
                      <label>
                        Calibration: height in cm,volume in L
                        <textarea
                          name="points"
                          placeholder={"0,0\n100,10000"}
                          defaultValue={t.calibration
                            ?.map((p) => `${p.height},${p.volume}`)
                            .join("\n")}
                          required
                        />
                      </label>
                      <Field
                        label="Low-stock reserve (L)"
                        name="reserve"
                        defaultValue={t.reserve ?? 1000}
                        type="number"
                        step="0.001"
                        min="0"
                      />
                      <button className="secondary">Save calibration</button>
                    </Form>
                  </div>
                ))}
                <Form action="tank" back="/setup">
                  <Field label="Tank name" name="name" />
                  <label>
                    Liquid product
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
                    label="Capacity (L)"
                    name="capacity"
                    type="number"
                    min="0.001"
                    step="0.001"
                  />
                  <Field
                    label="Opening stock (L)"
                    name="opening"
                    type="number"
                    min="0"
                    step="0.001"
                  />
                  <button className="primary">Add tank</button>
                </Form>
              </section>
              <section className="panel">
                <h2>Nozzle references</h2>
                {s.nozzles.map((n) => (
                  <div className="config-row" key={n.id}>
                    <strong>{n.name}</strong>
                    <span>{n.meter}</span>
                  </div>
                ))}
                <Form action="nozzle" back="/setup">
                  <Field label="Nozzle name" name="name" />
                  <label>
                    Tank (liquid fuel)
                    <select name="tank">
                      <option value="">No liquid tank / CNG</option>
                      {s.tanks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    CNG product (if no tank)
                    <select name="product">
                      <option value="">Choose for CNG only</option>
                      {s.products
                        .filter((p) => p.unit === "kg")
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <Field
                    label="Current totalizer"
                    name="meter"
                    type="number"
                    min="0"
                    step="0.001"
                  />
                  <button className="primary">Add nozzle</button>
                </Form>
              </section>
              <section className="panel">
                <h2>Team & portal access</h2>
                {users(user.tenant, true).map((u) => (
                  <div className="record-card" key={u.id}>
                    <strong>{u.name}</strong>{" "}
                    <span className="badge neutral">
                      {u.role} {u.active === false ? "· inactive" : ""}
                    </span>
                    <p className="muted">
                      {(u.outlets ?? [])
                        .map((id) => org.outlets.find((o) => o.id === id)?.name)
                        .join(", ")}
                    </p>
                    {u.role !== "owner" && (
                      <Form action="staff-access" back="/setup">
                        <input type="hidden" name="user" value={u.id} />
                        <input type="hidden" name="active" value="yes" />
                        <label>
                          Grant pump access
                          <select name="outletId">
                            {org.outlets.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Access change
                          <select name="mode">
                            <option value="add">Grant / reactivate</option>
                            <option value="remove">Remove selected pump</option>
                          </select>
                        </label>
                        <button className="secondary">Update access</button>
                      </Form>
                    )}
                    {u.id !== user.id && u.active !== false && (
                      <AccessForm kind="link">
                        <input type="hidden" name="user" value={u.id} />
                        <button className="secondary">
                          Issue one-time password link
                        </button>
                      </AccessForm>
                    )}
                    {u.role !== "owner" && u.active !== false && (
                      <Form action="staff-access" back="/setup">
                        <input type="hidden" name="user" value={u.id} />
                        <input type="hidden" name="active" value="no" />
                        <button className="secondary">
                          Deactivate user & end sessions
                        </button>
                      </Form>
                    )}
                  </div>
                ))}
                <Form action="staff" back="/setup">
                  <Field label="Staff / customer user name" name="name" />
                  <Field label="Email" name="email" type="email" />
                  <Field
                    label="Initial password (12+ characters)"
                    name="password"
                    type="password"
                  />
                  <label>
                    Role
                    <select name="role">
                      <option value="operator">Operator</option>
                      <option value="supervisor">Supervisor</option>
                      <option value="accountant">Accountant</option>
                      <option value="fleet">Fleet customer</option>
                      <option value="customer">Loyalty customer</option>
                    </select>
                  </label>
                  <label>
                    Linked customer/member (portal roles)
                    <select name="customerId">
                      <option value="">Staff account</option>
                      {org.customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · fleet
                        </option>
                      ))}
                      {org.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} · loyalty
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="primary">Create user</button>
                </Form>
              </section>
            </div>
          )}
        </>
      ) : (
        <section className="panel">
          <p>Select an individual pump to edit its details and equipment.</p>
        </section>
      )}
    </Shell>
  );
}

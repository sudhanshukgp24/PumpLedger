import { Truck, UserRound, Settings2 } from "lucide-react";
import type { State } from "@/lib/domain";
import { rupees } from "@/lib/domain";
import { vehicleAllowance } from "@/lib/fleet-controls";
import { Form, Field } from "./components";
export default function FleetIdentities({
  state: s,
  customer,
  back,
}: {
  state: State;
  customer: string;
  back: string;
}) {
  return (
    <div className="fleet-identity-list">
      <h3 className="fleet-group-title">Vehicles</h3>
      {s.vehicles
        .filter((v) => v.customer === customer)
        .map((v) => {
          const limits = vehicleAllowance(s, v);
          return (
            <section className="fleet-vehicle-card" key={v.id}>
              <div className="crew-main">
                <span className="activity-icon">
                  <Truck size={20} />
                </span>
                <div className="activity-identity">
                  <h3>{v.registration}</h3>
                  <small>Vehicle</small>
                </div>
                <span className="badge neutral">
                  {v.active ? "Active" : "Inactive"}
                </span>
              </div>
              <dl className="record-facts">
                <div>
                  <dt>Per fueling</dt>
                  <dd>
                    {v.transactionLimit
                      ? rupees(v.transactionLimit)
                      : "No vehicle limit"}
                  </dd>
                </div>
                <div>
                  <dt>Daily limit</dt>
                  <dd>
                    {v.dailyLimit ? rupees(v.dailyLimit) : "No vehicle limit"}
                  </dd>
                </div>
              </dl>
              <p>
                Today: {rupees(limits.used)} used · {rupees(limits.reserved)}{" "}
                reserved
              </p>
              <details className="fleet-edit">
                <summary>
                  <Settings2 size={15} /> Edit limits & status
                </summary>
                <p className="muted">
                  Set a limit to ₹0 to remove that vehicle limit.
                </p>
                <Form action="vehicle-limits" back={back}>
                  <input type="hidden" name="vehicle" value={v.id} />
                  <Field
                    label="Per-fueling limit (₹)"
                    name="transactionLimit"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue={(v.transactionLimit ?? 0) / 100}
                  />
                  <Field
                    label="Daily limit (₹)"
                    name="dailyLimit"
                    type="number"
                    step="0.01"
                    min="0"
                    defaultValue={(v.dailyLimit ?? 0) / 100}
                  />
                  <button className="secondary">Save vehicle limits</button>
                </Form>
                <p className="muted">
                  Deactivating revokes this vehicle’s QR credentials and
                  releases pending authorizations.
                </p>
                <Form action="fleet-entity-status" back={back}>
                  <input type="hidden" name="entity" value={v.id} />
                  <input type="hidden" name="kind" value="vehicle" />
                  <input
                    type="hidden"
                    name="active"
                    value={v.active ? "no" : "yes"}
                  />
                  <button className="secondary">
                    {v.active ? "Deactivate vehicle" : "Reactivate vehicle"}
                  </button>
                </Form>
              </details>
            </section>
          );
        })}
      <h3 className="fleet-group-title">Drivers</h3>
      {s.drivers
        .filter((d) => d.customer === customer)
        .map((d) => (
          <section className="fleet-vehicle-card" key={d.id}>
            <div className="crew-main">
              <span className="activity-icon">
                <UserRound size={20} />
              </span>
              <div className="activity-identity">
                <h3>{d.name}</h3>
                <small>{d.active ? "Active driver" : "Inactive driver"}</small>
              </div>
            </div>
            <details className="fleet-edit">
              <summary>Manage driver</summary>
              <p className="muted">
                Deactivating revokes this driver’s QR credentials and releases
                pending authorizations.
              </p>
              <Form action="fleet-entity-status" back={back}>
                <input type="hidden" name="entity" value={d.id} />
                <input type="hidden" name="kind" value="driver" />
                <input
                  type="hidden"
                  name="active"
                  value={d.active ? "no" : "yes"}
                />
                <button className="secondary">
                  {d.active ? "Deactivate driver" : "Reactivate driver"}
                </button>
              </Form>
            </details>
          </section>
        ))}
      <p className="muted">
        Deactivation revokes related QR credentials and releases pending
        authorizations. Reactivation requires a new credential. Daily limits use
        IST dates across participating stations and include pending
        reservations.
      </p>
    </div>
  );
}

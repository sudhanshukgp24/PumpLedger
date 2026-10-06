import { pendingReadingGroups } from "@/lib/approvals";
import ReadingWorkspace from "./reading-workspace";
import Link from "next/link";
import { pageData } from "@/lib/page-data";
import { meterReference } from "@/lib/station-readings";
import { Shell, Notice, Form } from "../components";
import ReadingHistory from "./reading-history";
import ReadingFields from "./reading-fields";
import ReadingEntryMode from "./reading-entry-mode";
import BatchReadingFields from "./batch-reading-fields";
export default async function Readings({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const {
    user,
    state: s,
    team,
  } = await pageData(["owner", "supervisor", "accountant"]);
  const nozzles = s.nozzles.map((n) => {
    const p = s.products.find((p) => p.id === n.product)!;
    const reference = meterReference(s, n.id);
    return {
      id: n.id,
      name: n.name,
      product: p.name,
      unit: p.unit,
      price: p.price,
      prices: p.prices,
      meter: reference.meter,
      baseline: reference.key,
      fleetPayments: s.creditEvents
        .filter(
          (e) => e.meterNozzle === n.id && !e.reading && e.kind === "sale",
        )
        .map((e) => ({
          amount: e.amount,
          discount: e.discount ?? 0,
          at: e.at,
        })),
      fleetCredit: s.creditEvents
        .filter(
          (e) => e.meterNozzle === n.id && !e.reading && e.kind === "sale",
        )
        .reduce((sum, e) => sum + e.amount, 0),
      fleetDiscount: s.creditEvents
        .filter(
          (e) => e.meterNozzle === n.id && !e.reading && e.kind === "sale",
        )
        .reduce((sum, e) => sum + (e.discount ?? 0), 0),
      blocked: s.shifts.some(
        (sh) =>
          sh.status !== "approved" && sh.lines.some((l) => l.nozzle === n.id),
      ),
    };
  });
  const customers = s.customers.filter(
    (c) => c.active && c.outlets.includes(user.outlet ?? "main"),
  );
  const manage =
    ["owner", "supervisor"].includes(user.role) && user.outlet !== "all";
  return (
    <Shell
      user={user}
      outlet={user.outlet === "all" ? "All pumps" : s.outlet}
      active="/readings"
    >
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">STATION SALES</span>
          <h1>Readings</h1>
          <p>Meter readings and sales.</p>
        </div>
      </div>
      {manage && (
        <section className="panel">
          <ReadingWorkspace station={s.outlet}>
            {nozzles.length ? (
              <ReadingEntryMode
                single={
                  <Form
                    action="station-reading"
                    back="/readings"
                    className="form-grid reading-form"
                  >
                    <ReadingFields
                      key={nozzles.map((n) => n.baseline).join(",")}
                      nozzles={nozzles}
                      customers={customers}
                    />
                  </Form>
                }
                multiple={
                  <Form
                    action="station-readings"
                    back="/readings"
                    className="form-grid reading-form"
                  >
                    <BatchReadingFields
                      key={nozzles.map((n) => n.baseline).join(",")}
                      nozzles={nozzles}
                      customers={customers}
                    />
                  </Form>
                }
              />
            ) : (
              <p>
                Add products, tanks and nozzle opening references in Station
                setup first.
              </p>
            )}
          </ReadingWorkspace>
        </section>
      )}
      {user.outlet === "all" && (
        <p className="scope-hint">
          Viewing all pumps. Select an individual pump in the workspace switcher
          to record a new reading.
        </p>
      )}
      {user.role === "owner" && pendingReadingGroups(s.readings).length > 0 && (
        <section className="panel" id="reading-approvals">
          <h2>Pending approvals ({pendingReadingGroups(s.readings).length})</h2>
          <Link className="primary" href="/approvals">
            Open approvals →
          </Link>
        </section>
      )}
      <section className="panel">
        <h2>Reading history</h2>
        <ReadingHistory
          rows={s.readings.map((r) => ({
            id: r.id,
            approval: r.approval,
            businessDate: r.businessDate,
            reference: r.reference,
            at: r.at,
            nozzleName: r.nozzleName,
            productName: r.productName,
            opening: r.opening,
            closing: r.closing,
            quantity: r.quantity,
            unit: r.unit,
            sale: r.sale,
            cash: r.cash,
            digital: r.digital,
            upi: r.upi,
            card: r.card,
            credit: r.credit,
            pump: s.outlets.find((o) => o.id === r.outlet)?.name ?? s.outlet,
          }))}
        />
      </section>
      {s.shifts.length > 0 && (
        <section className="panel">
          <h2>Historical records</h2>
          <p>
            Earlier combined shift records retain their original readings,
            receipts and approval snapshots.
          </p>
          <Link className="secondary" href="/readings/legacy">
            Review legacy reading sessions
          </Link>
        </section>
      )}
    </Shell>
  );
}

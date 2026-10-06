import ReadingApproval from "../reading-approval";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pageData } from "@/lib/page-data";
import { dateTime, quantity, rupees } from "@/lib/domain";
import { meterReference } from "@/lib/station-readings";
import { Shell, Notice, Form } from "../../components";
import ReadingFields from "../reading-fields";
export default async function Reading({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const {
    user,
    state: s,
    team,
  } = await pageData(["owner", "supervisor", "accountant"]);
  const { id } = await params;
  const r = s.readings.find((r) => r.id === id);
  if (!r) notFound();
  const latest =
    s.readings.filter((x) => x.nozzle === r.nozzle).at(-1)?.id === r.id;
  const matched = r.collections.some((c) =>
    s.settlements.some((x) => x.collectionIds.includes(c.id)),
  );
  const nozzles = [
    {
      id: r.nozzle,
      name: r.nozzleName,
      product: r.productName,
      unit: r.unit,
      price: r.price,
      meter: r.opening,
      baseline: meterReference(s, r.nozzle).key,
      blocked: false,
    },
  ];
  return (
    <Shell user={user} outlet={s.outlet} active="/readings">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            {r.approval?.status === "pending"
              ? "PENDING APPROVAL"
              : "RECORDED READING"}{" "}
            · REVISION {r.revision}
          </span>
          <h1>{r.reference}</h1>
          <p>
            {dateTime(r.at)} ·{" "}
            {team.find((u) => u.id === r.by)?.name ?? "Former manager"} ·{" "}
            {r.nozzleName}
          </p>
        </div>
        <Link className="secondary" href="/readings">
          All readings
        </Link>
      </div>
      <section className="panel">
        <h2>Sale and payments</h2>
        <div className="summary-strip">
          <div>
            <small>Meter</small>
            <strong>
              {quantity(r.opening)} → {quantity(r.closing)}
            </strong>
          </div>
          <div>
            <small>Fuel sold · {r.productName}</small>
            <strong>
              {quantity(r.quantity)} {r.unit}
            </strong>
          </div>
          <div>
            <small>Sale</small>
            <strong>{rupees(r.sale)}</strong>
          </div>
          <div>
            <small>
              {r.upi !== undefined
                ? "Cash / UPI / Card / Credit"
                : "Cash / Digital / Credit"}
            </small>
            <strong>
              {rupees(r.cash)} /{" "}
              {r.upi !== undefined
                ? `${rupees(r.upi)} / ${rupees(r.card ?? 0)}`
                : rupees(r.digital)}{" "}
              / {rupees(r.credit)}
            </strong>
          </div>
        </div>
        <p>
          Price snapshot ₹{r.price}/{r.unit}. Posted {dateTime(r.recordedAt)}.
          Stock outflow {quantity(r.outflow)} {r.unit}.
        </p>
        {r.paymentAllocation === "proportional" && (
          <p>Batch payments allocated proportionally to nozzle sales.</p>
        )}
        {(r.upi !== undefined || r.card !== undefined) &&
          r.digital > (r.upi ?? 0) + (r.card ?? 0) && (
            <p>
              Legacy digital: {rupees(r.digital - (r.upi ?? 0) - (r.card ?? 0))}
            </p>
          )}
        {r.photos.map((photo) => (
          <a
            className="secondary"
            key={photo}
            href={`/api/media?id=${photo}`}
            target="_blank"
          >
            View totalizer photo
          </a>
        ))}
        <a
          className="secondary"
          href={`/api/export?format=reading&reading=${r.id}`}
        >
          Download reading record
        </a>
      </section>
      {r.approval && (
        <section className="panel">
          <h2>Owner approval</h2>
          <ReadingApproval
            records={
              r.batch && r.paymentAllocation === "proportional"
                ? s.readings.filter(
                    (x) =>
                      x.batch === r.batch &&
                      x.approval?.status === r.approval?.status,
                  )
                : [r]
            }
            user={user}
            team={team}
            back={`/readings/${id}`}
          />{" "}
        </section>
      )}
      <section className="panel">
        <h2>Payment receipts</h2>
        {r.collections.map((c) => (
          <p key={c.id}>
            {c.method === "upi"
              ? "UPI"
              : c.method === "card"
                ? "Card"
                : c.channel}{" "}
            · {rupees(c.amount)} · {c.reference} · <code>{c.id}</code>
          </p>
        ))}
        {r.customer && (
          <p>
            Customer account:{" "}
            {s.customers.find((c) => c.id === r.customer)?.name}
          </p>
        )}
      </section>
      {user.role === "owner" && user.outlet !== "all" && (
        <section className="panel">
          <h2>Correct reading and payments</h2>
          {latest &&
          !matched &&
          !(r.batch && r.approval?.status === "pending") ? (
            <>
              <p>
                Only the latest reading on a nozzle can be corrected. Original
                records and accounting reversals are retained.
              </p>
              <Form
                className="form-grid reading-form"
                action="station-reading-correct"
                back={`/readings/${id}`}
              >
                <input type="hidden" name="reading" value={id} />
                <input type="hidden" name="revision" value={r.revision} />
                <ReadingFields
                  key={r.revision}
                  nozzles={nozzles}
                  customers={s.customers.filter((c) =>
                    c.outlets.includes(r.outlet),
                  )}
                  initial={r}
                />
              </Form>
            </>
          ) : (
            <p>
              {r.batch && r.approval?.status === "pending"
                ? "Approve the batch payment variance before correcting individual readings."
                : matched
                  ? "Return the matched bank settlement for review before correcting."
                  : "A later reading depends on this record. Historical meter intervals are locked."}
            </p>
          )}
        </section>
      )}
      <section className="panel">
        <h2>Correction history</h2>
        {r.history.map((h, i) => (
          <details key={i}>
            <summary>
              {dateTime(h.at)} · {h.reason}
            </summary>
            <pre>{h.snapshot}</pre>
          </details>
        ))}
        {!r.history.length && <p>No corrections.</p>}
      </section>
    </Shell>
  );
}

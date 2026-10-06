import { notFound } from "next/navigation";
import { pageData } from "@/lib/page-data";
import {
  lineTotal,
  quantity,
  rupees,
  ownShift,
  shiftTotals,
  dateTime,
} from "@/lib/domain";
import { Shell, Notice, Form, Field, Badge } from "../../../components";
export default async function ShiftPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const {
    user,
    state: s,
    team,
  } = await pageData(["owner", "supervisor", "operator", "accountant"]);
  const { id } = await params;
  const sh = s.shifts.find((x) => x.id === id);
  if (
    !sh ||
    (user.role === "operator" && !sh.lines.some((l) => l.operator === user.id))
  )
    notFound();
  const t = shiftTotals(ownShift(sh, user)),
    back = `/readings/legacy/${id}`,
    manage = ["owner", "supervisor"].includes(user.role),
    canEdit =
      sh.status !== "approved" &&
      user.role !== "accountant" &&
      user.outlet !== "all";
  const hidden = (
    <>
      <input type="hidden" name="shift" value={id} />
      <input type="hidden" name="revision" value={sh.revision ?? 0} />
    </>
  );
  const mine = sh.lines.filter(
    (l) => user.role !== "operator" || l.operator === user.id,
  );
  return (
    <Shell
      user={user}
      outlet={s.outlets.find((o) => o.id === sh.outlet)?.name ?? s.outlet}
      active="/readings"
    >
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            LEGACY READING SESSION · REVISION {sh.revision}
          </span>
          <h1>{sh.name}</h1>
          <p>
            Opened {dateTime(sh.startedAt)} · Business date {sh.businessDate}
          </p>
        </div>
        <Badge status={sh.status} />
      </div>
      <div className="summary-strip">
        <div>
          <small>Recorded net sales</small>
          <strong>{rupees(t.sale)}</strong>
        </div>
        <div>
          <small>Recorded receipts</small>
          <strong>{rupees(t.collections)}</strong>
        </div>
        <div>
          <small>Account fueling</small>
          <strong>{rupees(t.credit)}</strong>
        </div>
        <div>
          <small>Accounted − expected</small>
          <strong>
            {t.difference === null ? "Pending" : rupees(t.difference)}
          </strong>
        </div>
      </div>
      <section className="panel">
        <h2>1. Nozzle evidence</h2>
        <p className="muted">
          Opening observations do not overwrite the reference. Testing, own use
          and sampling have distinct sale/stock effects.
        </p>
        {mine.map((l) => (
          <div className="reading-card" key={l.nozzle}>
            <div className="panel-heading">
              <div>
                <h3>{s.nozzles.find((n) => n.id === l.nozzle)?.name}</h3>
                <p>
                  Reference {quantity(l.opening)} {l.unit} · ₹{l.price}/{l.unit}{" "}
                  · {team.find((u) => u.id === l.operator)?.name}
                </p>
                <small>
                  Observed opening:{" "}
                  {l.observed === undefined
                    ? "Not submitted"
                    : quantity(l.observed)}
                </small>
              </div>
              <strong>
                {lineTotal(l)
                  ? rupees(lineTotal(l)!.value)
                  : "Awaiting reading"}
              </strong>
            </div>
            {canEdit && (
              <>
                {sh.status === "open" && l.observed === undefined && (
                  <Form action="opening" back={back}>
                    {hidden}
                    <input type="hidden" name="nozzle" value={l.nozzle} />
                    <Field
                      label={`Observed opening (${l.unit})`}
                      name="observed"
                      type="number"
                      min="0"
                      step="0.001"
                    />
                    <button className="secondary">Confirm opening</button>
                  </Form>
                )}
                <Form action="reading" back={back}>
                  {hidden}
                  <input type="hidden" name="nozzle" value={l.nozzle} />
                  <Field
                    label={`Closing totalizer (${l.unit})`}
                    name="closing"
                    type="number"
                    step="0.001"
                    min="0"
                    defaultValue={l.closing ?? undefined}
                  />
                  <Field
                    label={`Testing (${l.unit})`}
                    name="testing"
                    type="number"
                    step="0.001"
                    min="0"
                    defaultValue={l.testing}
                  />
                  <Field
                    label={`Testing returned (${l.unit})`}
                    name="returned"
                    type="number"
                    step="0.001"
                    min="0"
                    defaultValue={l.returned}
                  />
                  <Field
                    label={`Own use (${l.unit})`}
                    name="ownUse"
                    type="number"
                    min="0"
                    step="0.001"
                    defaultValue={l.ownUse ?? 0}
                  />
                  <Field
                    label={`Sampling (${l.unit})`}
                    name="sampling"
                    type="number"
                    min="0"
                    step="0.001"
                    defaultValue={l.sampling ?? 0}
                  />
                  <Field
                    label="Correction / reset reason"
                    name="reason"
                    required={false}
                  />
                  {manage && (
                    <>
                      <Field
                        label="Meter before reset (optional)"
                        name="resetBefore"
                        type="number"
                        min="0"
                        step="0.001"
                        required={false}
                      />
                      <Field
                        label="Meter after reset (optional)"
                        name="resetAfter"
                        type="number"
                        min="0"
                        step="0.001"
                        required={false}
                      />
                    </>
                  )}
                  <label>
                    Reading photo (PNG/JPEG, under 3 MB)
                    <input
                      name="attachment"
                      type="file"
                      accept="image/png,image/jpeg"
                      capture="environment"
                    />
                  </label>
                  <button className="primary">Save reading</button>
                </Form>
              </>
            )}
            {!canEdit && (
              <p>
                Closing {l.closing === null ? "Pending" : quantity(l.closing)}{" "}
                {l.unit} · Sale{" "}
                {lineTotal(l) ? quantity(lineTotal(l)!.quantity) : "Pending"}{" "}
                {l.unit}
              </p>
            )}
            {l.photos?.map((photo) => (
              <a
                key={photo}
                className="text-link"
                href={`/api/media?id=${photo}`}
                target="_blank"
                rel="noreferrer"
              >
                View reading evidence ·{" "}
              </a>
            ))}
            {!!l.corrections?.length && (
              <details>
                <summary>Reading history ({l.corrections.length})</summary>
                {l.corrections.map((c, index) => (
                  <p key={index}>
                    {dateTime(c.at)} · {c.before ?? "Missing"} → {c.after} ·{" "}
                    {c.reason}
                  </p>
                ))}
              </details>
            )}
          </div>
        ))}
      </section>
      <section className="panel">
        <h2>2. Employee handover & receipts</h2>
        <p className="muted">
          Declarations never post money by themselves. Verification checks
          independent channel amounts and receipt totals.
        </p>
        {t.rows
          .filter((r) => user.role !== "operator" || r.operator === user.id)
          .map((r) => (
            <div className="reading-card" key={r.operator}>
              <h3>{team.find((u) => u.id === r.operator)?.name}</h3>
              <p>
                Expected {rupees(r.expected)} · Difference{" "}
                {r.ready ? rupees(r.difference!) : "Pending"} ·{" "}
                {r.handover?.checked ? "Checked" : "Not checked"}
              </p>
              {canEdit && !r.handover?.checked && (
                <Form action="handover" back={back}>
                  {hidden}
                  <input type="hidden" name="operator" value={r.operator} />
                  <Field
                    label="Cash (₹)"
                    name="cash"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={(r.handover?.cash ?? 0) / 100}
                  />
                  <Field
                    label="Digital receipts (₹)"
                    name="digital"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={(r.handover?.digital ?? 0) / 100}
                  />
                  <Field
                    label="Account fueling (₹)"
                    name="credit"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={(r.handover?.credit ?? 0) / 100}
                  />
                  <label>
                    Customer for unrecorded account fueling
                    <select
                      name="customer"
                      defaultValue={r.handover?.customer ?? ""}
                    >
                      <option value="">
                        No customer credit / already recorded separately
                      </option>
                      {s.customers
                        .filter(
                          (c) =>
                            c.active && c.outlets.includes(sh.outlet ?? "main"),
                        )
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button className="primary">Save declaration</button>
                </Form>
              )}
              {manage && canEdit && r.handover && (
                <Form action="review" back={back}>
                  {hidden}
                  <input type="hidden" name="operator" value={r.operator} />
                  <input
                    type="hidden"
                    name="checked"
                    value={r.handover.checked ? "no" : "yes"}
                  />
                  {!r.handover.checked && (
                    <>
                      <Field
                        label="Counted cash (₹)"
                        name="cash"
                        type="number"
                        min="0"
                        step="0.01"
                      />
                      <Field
                        label="Verified digital (₹)"
                        name="digital"
                        type="number"
                        min="0"
                        step="0.01"
                      />
                      <Field
                        label="Verified account fueling (₹)"
                        name="credit"
                        type="number"
                        min="0"
                        step="0.01"
                      />
                    </>
                  )}
                  <Field
                    label="Review / return note"
                    name="note"
                    required={false}
                  />
                  <button className="secondary">
                    {r.handover.checked
                      ? "Return for correction"
                      : "Verify handover"}
                  </button>
                </Form>
              )}
              {r.handover?.checkedAt && (
                <small>
                  Verified {dateTime(r.handover.checkedAt)} by{" "}
                  {team.find((u) => u.id === r.handover?.checkedBy)?.name}
                </small>
              )}
            </div>
          ))}
        {manage && canEdit && (
          <details>
            <summary>
              Add individual receipt (optional instead of totals during
              verification)
            </summary>
            <Form action="collection" back={back}>
              {hidden}
              <label>
                Operator
                <select name="operator">
                  {t.rows.map((r) => (
                    <option key={r.operator} value={r.operator}>
                      {team.find((u) => u.id === r.operator)?.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Channel
                <select name="channel">
                  <option value="cash">Cash</option>
                  <option value="digital">Digital</option>
                  <option value="credit">Customer account</option>
                </select>
              </label>
              <Field
                label="Receipt amount (₹)"
                name="amount"
                type="number"
                step="0.01"
                min="0.01"
              />
              <Field label="Receipt reference" name="reference" />
              <label>
                Customer (account channel)
                <select name="customer">
                  <option value="">Not applicable</option>
                  {s.customers
                    .filter((c) => c.outlets.includes(sh.outlet ?? "main"))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              <button className="primary">Record receipt</button>
            </Form>
          </details>
        )}
        {(sh.collections ?? [])
          .filter((c) => user.role !== "operator" || c.operator === user.id)
          .map((c) => (
            <div className="record-card" key={c.id}>
              <strong>
                {c.channel} · {rupees(c.amount)} {c.voided ? "· Voided" : ""}
              </strong>
              <p>{c.reference}</p>
              {manage && canEdit && !c.voided && (
                <Form action="void-collection" back={back}>
                  {hidden}
                  <input type="hidden" name="collection" value={c.id} />
                  <Field label="Receipt correction reason" name="reason" />
                  <button className="secondary">Void receipt</button>
                </Form>
              )}
            </div>
          ))}
      </section>
      <section className="panel">
        <h2>3. Investigations</h2>
        {(sh.issues ?? [])
          .filter(
            (issue) =>
              user.role !== "operator" ||
              issue.assignee === user.id ||
              issue.assignee === user.name,
          )
          .map((issue) => (
            <div className="record-card" key={issue.id}>
              <strong>
                {issue.area}: {issue.description}
              </strong>
              <p>
                Responsible: {issue.assignee} ·{" "}
                {issue.resolved ? issue.resolution : "Open"}
              </p>
              {manage && canEdit && !issue.resolved && (
                <Form action="resolve" back={back}>
                  {hidden}
                  <input type="hidden" name="issue" value={issue.id} />
                  <Field label="Resolution explanation" name="resolution" />
                  <button className="secondary">Resolve investigation</button>
                </Form>
              )}
            </div>
          ))}
        {manage && canEdit && (
          <Form action="issue" back={back}>
            {hidden}
            <label>
              Area
              <select name="area">
                <option>readings</option>
                <option>money</option>
                <option>stock</option>
              </select>
            </label>
            <Field label="Issue description" name="description" />
            <Field label="Responsible person" name="assignee" />
            <button className="secondary">Open investigation</button>
          </Form>
        )}
      </section>
      {manage && canEdit && sh.status === "open" && (
        <section className="panel">
          <h2>End shift</h2>
          <Form action="close" back={back}>
            {hidden}
            <button className="primary">End shift</button>
          </Form>
        </section>
      )}
      {user.role === "owner" && sh.status === "closed" && canEdit && (
        <section className="panel">
          <h2>Owner sign-off</h2>
          <p>
            Complete readings, checked handovers and resolved investigations are
            required.
          </p>
          <Form action="approve" back={back}>
            {hidden}
            <label className="check">
              <input type="checkbox" name="acknowledge" value="yes" /> I
              acknowledge each individual shortage or excess.
            </label>
            <Field
              label="Difference explanation (required if any)"
              name="note"
              required={false}
            />
            <button className="primary">Sign off shift</button>
          </Form>
        </section>
      )}
      {sh.status === "approved" && (
        <section className="panel">
          <h2>
            Signed off by {team.find((u) => u.id === sh.approvedBy)?.name}
          </h2>
          <p>
            {sh.approvedAt && dateTime(sh.approvedAt)} ·{" "}
            {sh.note || "No employee differences."}
          </p>
          {user.role !== "operator" && (
            <a
              className="secondary"
              href={`/api/export?format=report&shift=${sh.id}`}
            >
              Download approved report
            </a>
          )}
          {user.role === "owner" && user.outlet !== "all" && (
            <Form action="reopen" back={back}>
              <input type="hidden" name="shift" value={id} />
              <Field label="Reopening reason" name="reason" />
              <button className="secondary">Reopen for correction</button>
            </Form>
          )}
        </section>
      )}
      {user.role !== "operator" && !!sh.history?.length && (
        <section className="panel">
          <h2>Approval revision history</h2>
          {sh.history.map((h, index) => (
            <p key={index}>
              {dateTime(h.at)} · {h.by} · {h.reason}
            </p>
          ))}
        </section>
      )}
    </Shell>
  );
}

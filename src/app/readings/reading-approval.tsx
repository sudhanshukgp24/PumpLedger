export { pendingReadingGroups } from "@/lib/approvals";
import Link from "next/link";
import {
  dateTime,
  rupees,
  type Actor,
  type StationReading,
} from "@/lib/domain";
import { readingDifference } from "@/lib/reading-payments";
import { Form } from "../components";

export default function ReadingApproval({
  records,
  user,
  back,
  team,
  station,
}: {
  records: StationReading[];
  user: Actor;
  back: string;
  team: { id: string; name: string }[];
  station?: { id: string; name: string };
}) {
  const reading = records[0];
  const difference = records.reduce((sum, r) => sum + readingDifference(r), 0);
  const sale = records.reduce((sum, r) => sum + r.sale, 0);
  const pending = reading.approval?.status === "pending";
  return (
    <article
      id={`approval-${reading.id}`}
      className="reading-approval-card"
      data-approval-reading={reading.id}
    >
      <div className="panel-heading">
        <div>
          <h3>
            {records.length > 1
              ? `${records.length} nozzle readings`
              : reading.nozzleName}
          </h3>
          <small>
            {station ? `${station.name} · ` : ""}
            {dateTime(reading.at)}
          </small>
        </div>
        <span
          className={`reading-approval-status ${pending ? "pending" : "approved"}`}
        >
          {pending ? "Awaiting owner approval" : "Variance approved"}
        </span>
      </div>
      <div className="summary-strip">
        <div>
          <small>Sales</small>
          <strong>{rupees(sale)}</strong>
        </div>
        <div>
          <small>Payment total</small>
          <strong>{rupees(sale - difference)}</strong>
        </div>
        <div>
          <small>{difference >= 0 ? "Shortage" : "Excess"}</small>
          <strong>{rupees(Math.abs(difference))}</strong>
        </div>
      </div>
      {records.length > 1 && (
        <div className="reading-approval-links">
          {records.map((r) => (
            <Link key={r.id} href={`/readings/${r.id}`}>
              {r.nozzleName}
            </Link>
          ))}
        </div>
      )}
      {pending ? (
        <>
          <p className="muted">
            Accounting export and bank matching await approval.
          </p>
          {user.role === "owner" && (station || user.outlet !== "all") ? (
            <Form
              action="station-reading-approve"
              back={back}
              className="reading-approval-form"
            >
              {station && (
                <input type="hidden" name="station" value={station.id} />
              )}
              <input type="hidden" name="reading" value={reading.id} />
              <input type="hidden" name="revision" value={reading.revision} />
              <label>
                Approval note
                <input name="note" required maxLength={500} />
              </label>
              <button className="primary" type="submit">
                Approve variance
              </button>
            </Form>
          ) : user.role === "owner" ? (
            <p className="scope-hint">
              Select this station to approve the variance.
            </p>
          ) : null}
        </>
      ) : (
        <p>
          Approved by{" "}
          {team.find((u) => u.id === reading.approval?.by)?.name ?? "Owner"}
          {reading.approval?.at
            ? ` · ${dateTime(reading.approval.at)}`
            : ""} · {reading.approval?.note}
        </p>
      )}
      {!back.startsWith(`/readings/${reading.id}`) && (
        <Link className="text-link" href={`/readings/${reading.id}`}>
          View reading →
        </Link>
      )}
    </article>
  );
}

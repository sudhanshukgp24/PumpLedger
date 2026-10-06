import Link from "next/link";
import { ChevronDown, Fuel, ArrowUpRight } from "lucide-react";
import { quantity, rupees, normalizeDateLabel } from "@/lib/domain";
import type { HistoryRow } from "./readings/reading-history";

export function ShortDate({
  at,
  time = false,
}: {
  at: string;
  time?: boolean;
}) {
  return (
    <time dateTime={at}>
      {normalizeDateLabel(
        new Date(at).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          ...(time
            ? { hour: "numeric", minute: "2-digit" }
            : { day: "numeric", month: "short", year: "numeric" }),
        }),
      )}
    </time>
  );
}

export default function RecordPreview({ row }: { row: HistoryRow }) {
  return (
    <article
      className={`activity-card fuel-${row.productName.toLowerCase()}`}
      data-reading-id={row.id}
    >
      <div className="activity-main">
        <span className="activity-icon" aria-hidden="true">
          <Fuel size={20} />
        </span>
        <div className="activity-identity">
          <strong>{row.nozzleName}</strong>
          <small>{row.pump}</small>
        </div>
        <span className="fuel-chip">{row.productName}</span>
        <div className="activity-value">
          <strong>
            {quantity(row.quantity)} <small>{row.unit}</small>
          </strong>
          <small>Fuel sold</small>
        </div>
        <div className="activity-value sale">
          <strong>{rupees(row.sale)}</strong>
          <small>Sales</small>
        </div>
      </div>
      <div className="activity-footer">
        <span>
          <ShortDate at={row.at} /> · <ShortDate at={row.at} time /> IST
          {row.approval && (
            <small className={`reading-approval-status ${row.approval.status}`}>
              {row.approval.status === "pending"
                ? "Awaiting owner approval"
                : "Variance approved"}
            </small>
          )}
        </span>
        <details className="activity-details">
          <summary>
            Meter & payments <ChevronDown size={14} />
          </summary>
          <div className="activity-detail-body">
            <dl className="record-facts">
              <div>
                <dt>Opening meter</dt>
                <dd>
                  {quantity(row.opening)} {row.unit}
                </dd>
              </div>
              <div>
                <dt>Closing meter</dt>
                <dd>
                  {quantity(row.closing)} {row.unit}
                </dd>
              </div>
              <div>
                <dt>Cash</dt>
                <dd>{rupees(row.cash)}</dd>
              </div>
              {row.upi !== undefined || row.card !== undefined ? (
                <>
                  <div>
                    <dt>UPI</dt>
                    <dd>{rupees(row.upi ?? 0)}</dd>
                  </div>
                  <div>
                    <dt>Card</dt>
                    <dd>{rupees(row.card ?? 0)}</dd>
                  </div>
                  {row.digital > (row.upi ?? 0) + (row.card ?? 0) && (
                    <div>
                      <dt>Legacy digital</dt>
                      <dd>
                        {rupees(row.digital - (row.upi ?? 0) - (row.card ?? 0))}
                      </dd>
                    </div>
                  )}
                </>
              ) : (
                <div>
                  <dt>Digital</dt>
                  <dd>{rupees(row.digital)}</dd>
                </div>
              )}
              <div>
                <dt>Credit</dt>
                <dd>{rupees(row.credit)}</dd>
              </div>
            </dl>
            <small className="history-reference">
              Reference: {row.reference}
            </small>
          </div>
        </details>
        <Link
          prefetch={false}
          className="text-link"
          href={`/readings/${row.id}`}
        >
          View details <ArrowUpRight size={14} />
          <span className="sr-only"> {row.reference}</span>
        </Link>
      </div>
    </article>
  );
}

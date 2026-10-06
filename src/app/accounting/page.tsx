import { pageData } from "@/lib/page-data";
import { rupees, dateTime } from "@/lib/domain";
import {
  eligible,
  accountingIndex,
  postingReference,
  filterPostings,
} from "@/lib/accounting";
import { Shell } from "../components";
import Link from "next/link";
import PeriodFilter from "../period-filter";
import { resolvePeriod } from "@/lib/reporting";
import { localDate, quantity } from "@/lib/domain";
import { paginate } from "@/lib/pagination";
import HistoryPagination from "../history-pagination";
export default async function Accounting({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    period?: string;
    from?: string;
    to?: string;
    status?: string;
    kind?: string;
    q?: string;
  }>;
}) {
  const { user, state: s } = await pageData([
    "owner",
    "supervisor",
    "accountant",
  ]);
  const jobs = s.accounting.filter(
    (j) => user.outlet === "all" || j.outlet === user.outlet,
  );
  const query = await searchParams;
  const period = resolvePeriod(
    s,
    query,
    "all",
    localDate(),
    jobs.map((j) => localDate(j.at)),
  );
  const index = accountingIndex(s);
  const selected = period.error
    ? []
    : filterPostings(
        s,
        jobs,
        { ...query, from: period.from, to: period.to },
        index,
      );
  const exportParams = new URLSearchParams({
    from: period.from,
    to: period.to,
  });
  for (const key of ["status", "kind", "q"] as const)
    if (query[key]) exportParams.set(key, query[key]!);
  const pagination = paginate(selected.slice().reverse(), query.page, 20);
  return (
    <Shell user={user} outlet={s.outlet} active="/accounting">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ACCOUNTING HANDOFF</span>
          <h1>Accounting</h1>
          <p>Vouchers and posting status.</p>
        </div>
      </div>
      <PeriodFilter period={period} path="/accounting" query={query} />
      <div className="summary-strip">
        <div>
          <small>Matching postings</small>
          <strong>{quantity(selected.length)}</strong>
        </div>
        <div>
          <small>Ready / queued</small>
          <strong>
            {quantity(
              selected.filter(
                (j) => j.status === "queued" && eligible(s, j, index),
              ).length,
            )}
          </strong>
        </div>
        <div>
          <small>Failed</small>
          <strong>
            {selected.filter((j) => j.status === "failed").length}
          </strong>
        </div>
        <div>
          <small>Awaiting approval</small>
          <strong>
            {selected.filter((j) => !eligible(s, j, index)).length}
          </strong>
        </div>
      </div>
      <section className="panel">
        <h2>Reconciled exports</h2>
        <div className="actions-row">
          <a
            className="primary"
            href={`/api/export?format=tally&${exportParams}`}
          >
            Download Tally XML
          </a>
          <a
            className="secondary"
            href={`/api/export?format=accounting&${exportParams}`}
          >
            Download accounting CSV
          </a>
        </div>
        <p className="muted">
          Downloads include eligible entries matching the date, status, activity
          and search filters. Downloading does not mark entries as posted to an
          external provider.
        </p>
        <p className="muted">
          Matched readings are eligible immediately. Payment mismatches and
          legacy session-linked customer sales await owner approval. Advance
          receipts stay separate from fuel revenue. Repeated exports retain the
          same voucher IDs.
        </p>
        <details>
          <summary>Before importing into Tally</summary>
          <p className="notice">
            Before importing Tally XML, create the matching customer ledgers,
            Cash, Digital Clearing, Cash Differences, Fuel Sales and Operating
            Expenses in your Tally company. Validate sample vouchers with your
            accountant. Cash shortages/excesses use Cash Differences; digital
            receipts use Digital Clearing. Re-importing a file can duplicate
            vouchers depending on Tally settings; reconcile voucher IDs before
            each import. This export does not claim tax compliance or certified
            Zoho integration.
          </p>
        </details>
      </section>
      <section className="panel">
        <h2>Posting queue ({selected.length} matching)</h2>
        <details
          className="filter-drawer server-filters"
          open={!!(query.q || query.status || query.kind)}
        >
          <summary>Search & filter postings</summary>
          <form method="get" className="history-date-controls">
            <input type="hidden" name="period" value={period.preset} />
            <input type="hidden" name="from" value={period.from} />
            <input type="hidden" name="to" value={period.to} />
            <label>
              Search postings
              <input
                type="search"
                name="q"
                defaultValue={query.q ?? ""}
                placeholder="Reference, pump or voucher ID"
              />
            </label>
            <label>
              Posting status
              <select name="status" defaultValue={query.status ?? ""}>
                <option value="">All states</option>
                <option value="queued">Ready / queued</option>
                <option value="failed">Failed</option>
                <option value="exported">Exported</option>
                <option value="blocked">Awaiting approval</option>
              </select>
            </label>
            <label>
              Activity
              <select name="kind" defaultValue={query.kind ?? ""}>
                <option value="">All activities</option>
                {[...new Set(jobs.map((j) => j.kind))].map((kind) => (
                  <option key={kind}>{kind}</option>
                ))}
              </select>
            </label>
            <button className="secondary">Filter postings</button>
          </form>
        </details>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Activity</th>
                <th>Pump</th>
                <th>Amount</th>
                <th>State</th>
                <th>Source</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {pagination.rows.map((j) => (
                <tr key={j.id}>
                  <td>{j.kind}</td>
                  <td>
                    {s.outlets.find((o) => o.id === j.outlet)?.name ?? j.outlet}
                  </td>
                  <td>{rupees(j.amount)}</td>
                  <td>
                    <span
                      className={`badge ${j.status === "failed" ? "warning" : "neutral"}`}
                    >
                      {eligible(s, j, index)
                        ? j.status
                        : "Awaiting owner approval"}
                    </span>
                  </td>
                  <td>
                    {postingReference(s, j, index).href ? (
                      <Link href={postingReference(s, j, index).href!}>
                        {postingReference(s, j, index).label}
                      </Link>
                    ) : (
                      postingReference(s, j, index).label
                    )}
                    <small title={j.source}>Voucher {j.id}</small>
                  </td>
                  <td>{dateTime(j.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!selected.length && (
          <p className="empty-cell">No postings match the selected filters.</p>
        )}
        <HistoryPagination
          pagination={pagination}
          path="/accounting"
          query={query}
        />
      </section>
      <section className="panel">
        <h2>Accounting integration</h2>
        <p>
          Export and reconciliation available. Tally, Zoho and POS integrations
          are not connected. Provider validation required before live posting.
        </p>
      </section>
    </Shell>
  );
}

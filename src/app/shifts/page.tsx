import EmployeePicker from "../employee-picker";
import { Clock3, Users, ArrowUpRight } from "lucide-react";
import { ShortDate } from "../record-preview";
import Link from "next/link";
import { pageData } from "@/lib/page-data";
import { dateTime } from "@/lib/domain";
import { stationInputTime } from "@/lib/employee-shifts";
import { Shell, Notice, Form, Field } from "../components";
import { paginate } from "@/lib/pagination";
import HistoryPagination from "../history-pagination";
import { resolvePeriod, inPeriod } from "@/lib/reporting";
import { localDate, quantity } from "@/lib/domain";
import PeriodFilter from "../period-filter";
export default async function Shifts({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    saved?: string;
    page?: string;
    period?: string;
    from?: string;
    to?: string;
    status?: string;
    employee?: string;
  }>;
}) {
  const {
    user,
    state: s,
    team,
  } = await pageData(["owner", "supervisor", "operator", "accountant"]);
  const manage =
    ["owner", "supervisor"].includes(user.role) && user.outlet !== "all";
  const employees = team.filter(
    (u) =>
      !["fleet", "customer"].includes(u.role) &&
      (u.role === "owner" || u.outlets?.includes(user.outlet ?? "main")),
  );
  const query = await searchParams;
  const permitted = s.employeeShifts.filter(
    (sh) => user.role !== "operator" || sh.employees.includes(user.id),
  );
  const period = resolvePeriod(
    s,
    query,
    "all",
    localDate(),
    permitted.map((sh) => localDate(sh.startsAt)),
  );
  const visible = permitted.filter(
    (sh) =>
      inPeriod(localDate(sh.startsAt), period) &&
      (!query.status || sh.status === query.status) &&
      (!query.employee || sh.employees.includes(query.employee)),
  );
  const pagination = paginate(visible.slice().reverse(), query.page, 15);
  return (
    <Shell
      user={user}
      outlet={user.outlet === "all" ? "All pumps" : s.outlet}
      active="/shifts"
    >
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">EMPLOYEE MANAGEMENT</span>
          <h1>Employee shifts</h1>
          <p>Shift assignments · IST</p>
        </div>
      </div>
      {manage && (
        <section className="panel">
          <details
            className="entry-workspace"
            open={s.employeeShifts.length < 10}
          >
            <summary>
              <span className="entry-plus">+</span>
              <span>
                <strong>Assign an employee shift</strong>
                <small>Choose a time and the team on duty</small>
              </span>
              <span className="entry-open-label">Plan shift →</span>
            </summary>
            <Form action="employee-shift-create" back="/shifts">
              <Field label="Shift name" name="name" />
              <Field
                label="Starts at (IST)"
                name="startsAt"
                type="datetime-local"
                defaultValue={stationInputTime()}
              />
              <Field
                label="Ends at (IST)"
                name="endsAt"
                type="datetime-local"
                defaultValue={stationInputTime(
                  new Date(Date.now() + 8 * 3600000).toISOString(),
                )}
              />
              <EmployeePicker
                employees={employees.map((e) => ({
                  id: e.id,
                  name: e.name,
                  role: e.role,
                }))}
              />
              <Field label="Shift notes" name="note" required={false} />
              <button className="primary" disabled={!employees.length}>
                Assign shift
              </button>
            </Form>
          </details>
        </section>
      )}
      <section className="panel">
        <PeriodFilter period={period} path="/shifts" query={query} />
        <details className="filter-drawer server-filters">
          <summary>
            Filter shifts
            {(query.status || query.employee) && (
              <span className="filter-count">
                {[query.status, query.employee].filter(Boolean).length}
              </span>
            )}
          </summary>
          <form className="history-date-controls" method="get">
            <input type="hidden" name="period" value={period.preset} />
            <input type="hidden" name="from" value={period.from} />
            <input type="hidden" name="to" value={period.to} />
            <label>
              Shift status
              <select name="status" defaultValue={query.status ?? ""}>
                <option value="">All statuses</option>
                {["scheduled", "active", "completed", "cancelled"].map(
                  (status) => (
                    <option key={status}>{status}</option>
                  ),
                )}
              </select>
            </label>
            <label>
              Employee
              <select name="employee" defaultValue={query.employee ?? ""}>
                <option value="">All employees</option>
                {team
                  .filter((u) =>
                    user.role === "operator"
                      ? u.id === user.id
                      : user.outlet === "all" ||
                        u.outlets?.includes(user.outlet ?? "main") ||
                        u.role === "owner",
                  )
                  .map((u) => (
                    <option value={u.id} key={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
            <button className="secondary">Filter shifts</button>
          </form>
        </details>
        <p className="muted">
          {quantity(visible.length)} matching shifts · Staffing records only;
          sales are recorded in Readings.
        </p>
        <h2>
          {user.role === "operator" ? "My employee shifts" : "Employee shifts"}
        </h2>
        <div className="list">
          {pagination.rows.map((sh, index) => (
            <div key={sh.id}>
              {(index === 0 ||
                localDate(pagination.rows[index - 1].startsAt) !==
                  localDate(sh.startsAt)) && (
                <h3 className="activity-day">
                  <ShortDate at={sh.startsAt} />
                </h3>
              )}
              <article className="crew-card">
                <Link
                  prefetch={false}
                  className="crew-main"
                  href={`/shifts/${sh.id}`}
                >
                  <span className="activity-icon" aria-hidden="true">
                    <Clock3 size={20} />
                  </span>
                  <div className="activity-identity">
                    <h3>{sh.name.replace(/ · \d{4}-\d{2}-\d{2}$/, "")}</h3>
                    <small>
                      <ShortDate at={sh.startsAt} time /> –{" "}
                      <ShortDate at={sh.endsAt} time /> IST
                      {localDate(sh.startsAt) !== localDate(sh.endsAt) && (
                        <>
                          {" "}
                          · ends <ShortDate at={sh.endsAt} />
                        </>
                      )}
                    </small>
                    {user.outlet === "all" && (
                      <small>
                        {s.outlets.find((o) => o.id === sh.outlet)?.name}
                      </small>
                    )}
                  </div>
                  <span
                    className={`badge ${sh.status === "active" ? "blue" : "neutral"}`}
                  >
                    {sh.status === "scheduled" &&
                    Date.parse(sh.startsAt) <= Date.now()
                      ? "Due to start"
                      : sh.status}
                  </span>
                  <span className="text-link crew-manage">
                    Manage <ArrowUpRight size={15} />
                  </span>
                </Link>
                <details className="crew-members">
                  <summary>
                    <Users size={15} />
                    <span className="crew-avatars" aria-hidden="true">
                      {sh.employees.slice(0, 3).map((id) => (
                        <i key={id}>
                          {(team.find((u) => u.id === id)?.name ?? "?")
                            .split(" ")
                            .slice(0, 2)
                            .map((n) => n[0])
                            .join("")}
                        </i>
                      ))}
                    </span>
                    {sh.employees.length} employees · View team
                  </summary>
                  <div className="member-chips">
                    {sh.employees.map((id) => (
                      <span key={id}>
                        {team.find((u) => u.id === id)?.name ??
                          "Former employee"}
                      </span>
                    ))}
                  </div>
                </details>
              </article>
            </div>
          ))}
          {!visible.length && (
            <p className="empty-cell">
              {permitted.length
                ? "No employee shifts match these filters."
                : "No employee shifts assigned yet."}
            </p>
          )}
        </div>
        <HistoryPagination
          pagination={pagination}
          path="/shifts"
          query={query}
        />
      </section>
      {manage && (
        <p>
          <Link className="text-link" href="/readings">
            Record station readings and payments →
          </Link>
        </p>
      )}
      {s.shifts.some(
        (sh) =>
          user.role !== "operator" ||
          sh.lines.some((l) => l.operator === user.id),
      ) && (
        <section className="panel">
          <h2>Existing reading sessions</h2>
          <p>
            Earlier combined records remain available with their original
            readings and approvals.
          </p>
          <Link className="secondary" href="/readings/legacy">
            Open historical reading sessions
          </Link>
        </section>
      )}
    </Shell>
  );
}

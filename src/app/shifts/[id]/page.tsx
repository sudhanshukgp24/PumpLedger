import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { pageData } from "@/lib/page-data";
import { dateTime } from "@/lib/domain";
import { stationInputTime } from "@/lib/employee-shifts";
import { Shell, Notice, Form, Field } from "../../components";
export default async function EmployeeShiftPage({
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
  const sh = s.employeeShifts.find((x) => x.id === id);
  if (
    !sh &&
    s.shifts.some(
      (x) =>
        x.id === id &&
        (user.role !== "operator" ||
          x.lines.some((l) => l.operator === user.id)),
    )
  )
    redirect(`/readings/legacy/${id}`);
  if (!sh || (user.role === "operator" && !sh.employees.includes(user.id)))
    notFound();
  const back = `/shifts/${id}`;
  const manage =
    ["owner", "supervisor"].includes(user.role) &&
    !["completed", "cancelled"].includes(sh.status) &&
    user.outlet !== "all";
  const hidden = (
    <>
      <input type="hidden" name="employeeShift" value={id} />
      <input type="hidden" name="revision" value={sh.revision} />
    </>
  );
  const employees = team.filter(
    (u) =>
      !["fleet", "customer"].includes(u.role) &&
      (u.role === "owner" || u.outlets?.includes(sh.outlet)),
  );
  return (
    <Shell user={user} outlet={s.outlet} active="/shifts">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">EMPLOYEE SHIFT · {sh.status}</span>
          <h1>{sh.name}</h1>
          <p>
            {dateTime(sh.startsAt)} → {dateTime(sh.endsAt)} · IST
          </p>
        </div>
        <Link className="secondary" href="/shifts">
          All employee shifts
        </Link>
      </div>
      <section className="panel">
        <h2>Assigned employees</h2>
        {sh.employees.map((employee) => (
          <p key={employee}>
            {team.find((u) => u.id === employee)?.name ?? "Former employee"}
          </p>
        ))}
        <p>{sh.note}</p>
      </section>
      {manage && (
        <div className="module-grid">
          <section className="panel">
            <h2>Edit assignment</h2>
            <Form action="employee-shift-update" back={back}>
              {hidden}
              <Field label="Shift name" name="name" defaultValue={sh.name} />
              <Field
                label="Starts at (IST)"
                name="startsAt"
                type="datetime-local"
                defaultValue={stationInputTime(sh.startsAt)}
              />
              <Field
                label="Ends at (IST)"
                name="endsAt"
                type="datetime-local"
                defaultValue={stationInputTime(sh.endsAt)}
              />
              <fieldset className="employee-options">
                <legend>Assign employees</legend>
                {employees.map((e) => (
                  <label key={e.id}>
                    <input
                      type="checkbox"
                      name="employees"
                      value={e.id}
                      defaultChecked={sh.employees.includes(e.id)}
                    />{" "}
                    {e.name} · {e.role}
                  </label>
                ))}
              </fieldset>
              <Field
                label="Shift notes"
                name="note"
                required={false}
                defaultValue={sh.note}
              />
              <Field label="Reason for assignment change" name="reason" />
              <button className="primary">Update employee shift</button>
            </Form>
          </section>
          <section className="panel">
            <h2>Complete or cancel</h2>
            <Form action="employee-shift-complete" back={back}>
              {hidden}
              <Field label="Completion note" name="reason" />
              <button className="primary">Complete employee shift</button>
            </Form>
            <Form action="employee-shift-cancel" back={back}>
              {hidden}
              <Field label="Cancellation reason" name="reason" />
              <button className="secondary">Cancel employee shift</button>
            </Form>
            <p className="muted">
              Employee shift changes do not create or change sales, readings or
              accounting entries.
            </p>
          </section>
        </div>
      )}
      <section className="panel">
        <h2>Assignment history</h2>
        {sh.history.map((h, i) => (
          <details key={i}>
            <summary>
              {dateTime(h.at)} · {h.reason}
            </summary>
            <pre>{h.snapshot}</pre>
          </details>
        ))}
        {!sh.history.length && <p>No assignment changes.</p>}
      </section>
    </Shell>
  );
}

import type { Actor, EmployeeShift, State } from "./domain";
import { users } from "./store";
import { id, management, now, outlet, scoped, text } from "./rules";

// datetime-local fields refer to the station's Indian business timezone.
export function stationTime(value: unknown) {
  const raw = text(value, 40);
  const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(raw)
    ? raw + "+05:30"
    : raw;
  if (!Number.isFinite(Date.parse(at)))
    throw new Error("Enter a valid station date and time.");
  return new Date(at).toISOString();
}
export const stationInputTime = (value = new Date().toISOString()) =>
  new Date(Date.parse(value) + 330 * 60000).toISOString().slice(0, 16);

export function employeeShiftCommand(
  s: State,
  a: Actor,
  action: string,
  i: Record<string, unknown>,
) {
  management(a);
  const o = outlet(a, s);
  const existing =
    action === "employee-shift-create"
      ? undefined
      : scoped(s.employeeShifts, i.employeeShift, a);
  if (existing && Number(i.revision) !== existing.revision)
    throw new Error("Employee shift changed. Refresh before saving.");
  if (existing && ["completed", "cancelled"].includes(existing.status))
    throw new Error("Completed or cancelled employee shifts are locked.");
  const snapshot = existing ? JSON.stringify(existing) : "";
  if (
    action === "employee-shift-complete" ||
    action === "employee-shift-cancel"
  ) {
    const sh = existing!;
    if (
      action === "employee-shift-complete" &&
      Date.parse(sh.startsAt) > Date.now()
    )
      throw new Error("A future employee shift cannot be completed.");
    sh.history.push({
      at: now(),
      by: a.id,
      reason: text(i.reason, 500),
      snapshot,
    });
    sh.status =
      action === "employee-shift-complete" ? "completed" : "cancelled";
    if (sh.status === "completed") sh.completedAt = now();
    sh.revision++;
    return;
  }
  const startsAt = stationTime(i.startsAt),
    endsAt = stationTime(i.endsAt);
  if (Date.parse(endsAt) <= Date.parse(startsAt))
    throw new Error("Shift end must follow its start.");
  const employees = [
    ...new Set(
      (Array.isArray(i.employees) ? i.employees : [i.employees]).map(String),
    ),
  ];
  const team = users(a.tenant);
  if (
    !employees.length ||
    employees.some(
      (e) =>
        !team.some(
          (u) =>
            u.id === e &&
            !["fleet", "customer"].includes(u.role) &&
            (u.role === "owner" || u.outlets?.includes(o)),
        ),
    )
  )
    throw new Error("Choose active employees with access to this station.");
  if (
    s.employeeShifts.some(
      (sh) =>
        sh.id !== existing?.id &&
        !["completed", "cancelled"].includes(sh.status) &&
        employees.some((e) => sh.employees.includes(e)) &&
        Date.parse(sh.startsAt) < Date.parse(endsAt) &&
        Date.parse(sh.endsAt) > Date.parse(startsAt),
    )
  )
    throw new Error("An employee is already assigned to an overlapping shift.");
  const data = {
    name: text(i.name),
    employees,
    startsAt,
    endsAt,
    status:
      Date.parse(startsAt) > Date.now()
        ? ("scheduled" as const)
        : ("active" as const),
    note: String(i.note ?? "")
      .trim()
      .slice(0, 500),
  };
  if (existing) {
    existing.history.push({
      at: now(),
      by: a.id,
      reason: text(i.reason, 500),
      snapshot,
    });
    Object.assign(existing, data, { revision: existing.revision + 1 });
  } else
    s.employeeShifts.push({
      id: id(),
      outlet: o,
      by: a.id,
      revision: 0,
      history: [],
      ...data,
    } satisfies EmployeeShift);
}

import type { State, Actor } from "./domain";
import { db } from "./store";
import { owner, text, now } from "./rules";
export function stationUsage(s: State, id: string) {
  return {
    equipment:
      s.products.filter((x) => x.outlet === id).length +
      s.tanks.filter((x) => x.outlet === id).length +
      s.nozzles.filter((x) => x.outlet === id).length,
    history:
      s.shifts.filter((x) => x.outlet === id).length +
      s.employeeShifts.filter((x) => x.outlet === id).length +
      s.readings.filter((x) => x.outlet === id).length +
      s.receipts.filter((x) => x.outlet === id).length +
      s.measurements.filter((x) => x.outlet === id).length +
      s.creditEvents.filter((x) => x.outlet === id).length +
      s.reservations.filter((x) => x.outlet === id).length +
      s.rewards.filter((x) => x.outlet === id).length +
      s.expenses.filter((x) => x.outlet === id).length +
      s.settlements.filter((x) => x.outlet === id).length +
      s.accounting.filter((x) => x.outlet === id).length +
      s.bowsers.filter((x) => x.outlet === id).length +
      s.transfers.filter((x) => x.outlet === id).length +
      s.orders.filter((x) => x.outlet === id).length,
  };
}
export function manageStation(
  s: State,
  a: Actor,
  action: string,
  input: Record<string, unknown>,
) {
  owner(a);
  const station = s.outlets.find((x) => x.id === input.station);
  if (!station) throw new Error("Station not found.");
  if (action === "restore-outlet") {
    if (station.active !== false) throw new Error("Station is already active.");
    station.active = true;
    delete station.archivedAt;
    delete station.archiveReason;
    station.revision = (station.revision ?? 0) + 1;
    return;
  }
  if (String(input.confirmName ?? "").trim() !== station.name)
    throw new Error("Type the current station name to confirm.");
  if (
    input.revision !== undefined &&
    Number(input.revision) !== (station.revision ?? 0)
  )
    throw new Error("Station details changed. Refresh before continuing.");
  if (
    station.active !== false &&
    s.outlets.filter((x) => x.active !== false).length <= 1
  )
    throw new Error(
      "Keep at least one active station. Add another station first.",
    );
  if (action === "archive-outlet") {
    if (
      s.employeeShifts.some(
        (x) =>
          x.outlet === station.id && ["scheduled", "active"].includes(x.status),
      )
    )
      throw new Error("Complete or cancel employee shifts before archiving.");
    if (station.active === false)
      throw new Error("Station is already archived.");
    if (
      s.shifts.some((x) => x.outlet === station.id && x.status !== "approved")
    )
      throw new Error("Complete and sign off station shifts before archiving.");
    if (
      s.orders.some((x) => x.outlet === station.id && x.status === "scheduled")
    )
      throw new Error(
        "Complete or cancel scheduled deliveries before archiving.",
      );
    if (
      s.reservations.some(
        (x) =>
          x.outlet === station.id &&
          x.status === "reserved" &&
          Date.parse(x.expires) > Date.now(),
      )
    )
      throw new Error(
        "Resolve pending fueling authorizations before archiving.",
      );
    station.active = false;
    station.archivedAt = now();
    station.archiveReason = text(input.reason, 500);
    station.revision = (station.revision ?? 0) + 1;
    return;
  }
  const usage = stationUsage(s, station.id);
  if (usage.equipment || usage.history)
    throw new Error(
      "This station has equipment or operating history. Archive it to preserve its records.",
    );
  if (
    db
      .prepare("SELECT id FROM media WHERE tenant=? AND outlet=? LIMIT 1")
      .get(a.tenant, station.id)
  )
    throw new Error("Station evidence exists. Archive this station instead.");
  s.outlets = s.outlets.filter((x) => x.id !== station.id);
  s.alerts = s.alerts.filter((x) => x.outlet !== station.id);
  for (const c of s.customers)
    c.outlets = c.outlets.filter((x) => x !== station.id);
  for (const row of db
    .prepare("SELECT id,outlets FROM users WHERE tenant=?")
    .all(a.tenant)) {
    const grants = JSON.parse(String(row.outlets)) as string[];
    if (grants.includes(station.id)) {
      db.prepare("UPDATE users SET outlets=? WHERE id=?").run(
        JSON.stringify(grants.filter((x) => x !== station.id)),
        String(row.id),
      );
      db.prepare("DELETE FROM sessions WHERE user_id=? AND user_id<>?").run(
        String(row.id),
        a.id,
      );
    }
  }
  if (station.id === "main")
    s.outlet = s.outlets.find((x) => x.active !== false)!.name;
}

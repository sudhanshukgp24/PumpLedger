import { localDate, type State, type Vehicle } from "./domain";
export function vehicleAllowance(s: State, v: Vehicle) {
  const today = localDate();
  const used = Math.max(
    0,
    s.creditEvents
      .filter(
        (e) =>
          e.kind === "sale" && e.vehicle === v.id && localDate(e.at) === today,
      )
      .reduce(
        (sum, e) =>
          sum +
          e.amount +
          s.creditEvents
            .filter((r) => r.reverses === e.id)
            .reduce((n, r) => n + r.amount, 0),
        0,
      ),
  );
  const reserved = s.reservations
    .filter(
      (r) =>
        r.status === "reserved" &&
        Date.parse(r.expires) > Date.now() &&
        s.credentials.find((c) => c.id === r.credential)?.vehicle === v.id,
    )
    .reduce((sum, r) => sum + r.amount, 0);
  return {
    used,
    reserved,
    dailyAvailable: v.dailyLimit
      ? Math.max(0, v.dailyLimit - used - reserved)
      : Infinity,
  };
}

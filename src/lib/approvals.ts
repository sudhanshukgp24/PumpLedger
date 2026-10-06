import type { StationReading } from "./domain";

// Add further operational sections here when their approval workflow is implemented.
export const APPROVAL_SECTIONS = [
  { id: "readings", label: "Readings" },
] as const;
export function readingApprovalGroups(
  readings: StationReading[],
  status: "pending" | "approved" = "pending",
) {
  const groups = new Map<string, StationReading[]>();
  for (const reading of readings.filter((r) => r.approval?.status === status)) {
    const key =
      status === "pending" || reading.paymentAllocation === "proportional"
        ? (reading.batch ?? reading.id)
        : reading.id;
    groups.set(key, [...(groups.get(key) ?? []), reading]);
  }
  return [...groups.values()].sort(
    (a, b) =>
      Date.parse(b[0].approval?.at ?? b[0].recordedAt) -
      Date.parse(a[0].approval?.at ?? a[0].recordedAt),
  );
}
export const pendingReadingGroups = (readings: StationReading[]) =>
  readingApprovalGroups(readings);

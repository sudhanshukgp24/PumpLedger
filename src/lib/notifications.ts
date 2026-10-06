import type { Actor, Alert, State } from "./domain";
import { owner } from "./rules";
import { users } from "./store";

export const notificationSeen = (notification: Alert, userId: string) =>
  notification.seenBy
    ? notification.seenBy.includes(userId)
    : notification.read;
export const ownerNotifications = (s: State) =>
  [...s.alerts].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
export function markNotificationSeen(notification: Alert, userId: string) {
  if (!notification.seenBy && notification.read) return;
  notification.seenBy = [...new Set([...(notification.seenBy ?? []), userId])];
  notification.read = true; // Retains the historical station-alert acknowledgement.
}
export function notificationCommand(
  s: State,
  a: Actor,
  action: string,
  input: Record<string, unknown>,
) {
  owner(a);
  const targets =
    action === "notifications-seen"
      ? s.alerts
      : [s.alerts.find((n) => n.id === input.notification)];
  if (targets.some((n) => !n)) throw new Error("Notification not found.");
  for (const notification of targets) {
    const n = notification!;
    // Preserve legacy global acknowledgements when first creating user-specific state.
    if (!n.seenBy)
      n.seenBy = n.read
        ? users(a.tenant)
            .filter((u) => u.role === "owner")
            .map((u) => u.id)
        : [];
    if (action === "notification-unseen") {
      n.seenBy = n.seenBy.filter((id) => id !== a.id);
      n.read = false;
    } else markNotificationSeen(n, a.id);
  }
}

export function notificationFeed(
  s: State,
  a: Actor,
  view = "all",
  page = 1,
  limit = 20,
) {
  const all = ownerNotifications(s);
  const unseen = all.filter((n) => !notificationSeen(n, a.id)).length;
  const selected = all.filter((n) =>
    view === "unseen"
      ? !notificationSeen(n, a.id)
      : view === "seen"
        ? notificationSeen(n, a.id)
        : true,
  );
  const pages = Math.max(1, Math.ceil(selected.length / limit));
  const current = Math.min(
    pages,
    Math.max(1, Number.isSafeInteger(page) ? page : 1),
  );
  return {
    all: all.length,
    unseen,
    seen: all.length - unseen,
    page: current,
    pages,
    total: selected.length,
    items: selected.slice((current - 1) * limit, current * limit).map((n) => {
      const reading = s.readings.find((r) => r.id === n.reading);
      return {
        id: n.id,
        at: n.at,
        seen: notificationSeen(n, a.id),
        title: n.reading ? "Reading payment mismatch" : "Station alert",
        text: n.reading
          ? n.text.replace(" · Owner approval required.", "")
          : n.text,
        pump: s.outlets.find((o) => o.id === n.outlet)?.name ?? "Station",
        state:
          reading?.approval?.status === "pending"
            ? "Pending approval"
            : reading?.approval?.status === "approved"
              ? "Approved"
              : n.reading
                ? "Resolved"
                : undefined,
        href: n.reading
          ? reading?.approval?.status === "pending"
            ? `/approvals#approval-${reading.batch ? (s.readings.find((r) => r.batch === reading.batch && r.approval?.status === "pending")?.id ?? reading.id) : reading.id}`
            : `/readings/${n.reading}`
          : undefined,
      };
    }),
  };
}
export type NotificationFeed = ReturnType<typeof notificationFeed>;

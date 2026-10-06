export type OfflineEvent = {
  id: string;
  scope: string;
  action: string;
  back: string;
  capturedAt: string;
  values: Record<string, string>;
  status: "queued" | "failed" | "accepted";
  error?: string;
  acceptedAt?: string;
};
export const QUEUE_KEY = "pump-offline-events-v1";
export const OFFLINE_ACTIONS = ["reading", "opening", "handover"];
export function loadQueue(): OfflineEvent[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]");
  } catch {
    return [];
  }
}
export function writeQueue(events: OfflineEvent[]) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(events));
  window.dispatchEvent(new Event("pump-queue-change"));
}
export function enqueue(
  scope: string,
  action: string,
  back: string,
  data: FormData,
) {
  if (!OFFLINE_ACTIONS.includes(action))
    throw new Error("This action requires an online connection.");
  const attachment = data.get("attachment");
  if (attachment instanceof File && attachment.size)
    throw new Error(
      "Keep the photo on your device and attach it when online. Photo uploads cannot be queued.",
    );
  const values: Record<string, string> = {};
  for (const [key, value] of data)
    if (typeof value === "string") values[key] = value;
  const id = values.request;
  if (!id) throw new Error("Missing transaction ID.");
  const queue = loadQueue();
  const existing = queue.find((e) => e.id === id);
  if (existing) {
    if (JSON.stringify(existing.values) !== JSON.stringify(values))
      throw new Error(
        "This submission is already queued. Resolve it before changing its values.",
      );
    return existing;
  }
  if (queue.filter((e) => e.status !== "accepted").length >= 100)
    throw new Error(
      "The device queue is full. Resolve pending submissions before adding more.",
    );
  const event: OfflineEvent = {
    id,
    scope,
    action,
    back,
    capturedAt: values.capturedAt ?? new Date().toISOString(),
    values,
    status: "queued",
  };
  queue.push(event);
  writeQueue(queue);
  return event;
}

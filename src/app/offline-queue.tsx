"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { command } from "./actions";
import { loadQueue, writeQueue, type OfflineEvent } from "@/lib/offline";
export default function OfflineQueue({
  scope,
  expanded = false,
}: {
  scope: string;
  expanded?: boolean;
}) {
  const [events, setEvents] = useState<OfflineEvent[]>([]),
    [online, setOnline] = useState(true),
    [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const router = useRouter();
  const sync = async (retry = false) => {
    if (lock.current || !navigator.onLine) return;
    lock.current = true;
    setBusy(true);
    let accepted = false;
    try {
      for (const event of loadQueue().filter(
        (e) =>
          e.scope === scope &&
          (e.status === "queued" || (retry && e.status === "failed")),
      )) {
        const data = new FormData();
        for (const [key, value] of Object.entries(event.values))
          data.set(key, value);
        data.set("capturedAt", event.capturedAt);
        try {
          const result = await command(data);
          const queue = loadQueue();
          const current = queue.find((e) => e.id === event.id);
          if (!current) continue;
          if (result.error) {
            current.status = "failed";
            current.error = result.error;
          } else {
            current.status = "accepted";
            current.acceptedAt = new Date().toISOString();
            delete current.error;
            accepted = true;
          }
          writeQueue(queue);
        } catch {
          break;
        }
      }
    } finally {
      lock.current = false;
      setBusy(false);
      if (accepted) router.refresh();
    }
  };
  useEffect(() => {
    const update = () =>
      setEvents(loadQueue().filter((e) => e.scope === scope));
    const network = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) void sync();
    };
    update();
    network();
    window.addEventListener("pump-queue-change", update);
    window.addEventListener("online", network);
    window.addEventListener("pump-server-online", network);
    window.addEventListener("offline", network);
    return () => {
      window.removeEventListener("pump-queue-change", update);
      window.removeEventListener("online", network);
      window.removeEventListener("pump-server-online", network);
      window.removeEventListener("offline", network);
    };
  }, [scope]);
  const pending = events.filter((e) => e.status !== "accepted");
  if (!expanded && !pending.length && online) return null;
  return (
    <section className="notice" aria-label="Device submission queue">
      <strong>
        {online
          ? "Device submissions"
          : "Offline — server records may be stale"}
      </strong>
      <p>
        {pending.length} awaiting resolution ·{" "}
        {events.filter((e) => e.status === "accepted").length} accepted.{" "}
        {busy
          ? "Syncing…"
          : "Readings and declarations are validated again when submitted."}
      </p>
      {pending.length > 0 && (
        <button
          type="button"
          className="secondary"
          disabled={!online || busy}
          onClick={() => void sync(true)}
        >
          Retry pending submissions
        </button>
      )}
      {expanded &&
        events.map((e) => (
          <div className="record-card" key={e.id}>
            <strong>
              {e.action} · {e.status}
            </strong>
            <p>
              Captured {new Date(e.capturedAt).toLocaleString()} · {e.id}
            </p>
            {e.error && (
              <p className="form-error" role="alert">
                {e.error} Open the shift and compare current records before
                submitting a corrected form.
              </p>
            )}
            <details>
              <summary>Captured values</summary>
              <pre>{JSON.stringify(e.values, null, 2)}</pre>
            </details>
            {
              <button
                type="button"
                className="text-link"
                onClick={() =>
                  writeQueue(loadQueue().filter((x) => x.id !== e.id))
                }
              >
                {e.status === "accepted"
                  ? "Clear accepted record"
                  : "Discard rejected capture"}
              </button>
            }
          </div>
        ))}
    </section>
  );
}

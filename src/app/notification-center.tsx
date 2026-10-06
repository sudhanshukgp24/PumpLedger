"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCheck,
  Eye,
  EyeOff,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { NotificationFeed } from "@/lib/notifications";
import { clientId } from "@/lib/client-id";
import { command } from "./actions";
import { ShortDate } from "./record-preview";

type View = "all" | "unseen" | "seen";
export default function NotificationCenter({
  initial,
  scope,
  fullPage = false,
}: {
  initial: NotificationFeed;
  scope: string;
  fullPage?: boolean;
}) {
  const [feed, setFeed] = useState(initial);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("all");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const sequence = useRef(0);
  const alive = useRef(true);
  const request = useRef<{ key: string; id: string; at: string } | null>(null);
  const router = useRouter();
  const refresh = useCallback(async () => {
    const version = ++sequence.current;
    try {
      const response = await fetch(
        `/api/notifications?view=${view}&page=${page}${fullPage ? "" : "&compact=1"}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("Unable to load notifications.");
      const next: NotificationFeed = await response.json();
      if (alive.current && version === sequence.current) setFeed(next);
    } catch {
      /* Preserve the last confirmed inbox while offline. */
    }
  }, [view, page, fullPage]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      sequence.current++;
    };
  }, []);
  useEffect(() => {
    void refresh();
    const check = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(check, 15000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("notifications-updated", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("notifications-updated", check);
      sequence.current++;
    };
  }, [refresh, initial]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        bell.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const update = async (action: string, id?: string, href?: string) => {
    if (busy) return;
    const key = `${action}:${id ?? "all"}`;
    if (request.current?.key !== key)
      request.current = { key, id: clientId(), at: new Date().toISOString() };
    setBusy(key);
    setError("");
    try {
      const data = new FormData();
      data.set("action", action);
      data.set("back", "/notifications");
      data.set("request", request.current.id);
      data.set("capturedAt", request.current.at);
      data.set("capturedScope", scope);
      if (id) data.set("notification", id);
      const result = await command(data);
      if (result.error) {
        setError(result.error);
        return;
      }
      request.current = null;
      await refresh();
      window.dispatchEvent(new Event("notifications-updated"));
      if (href) {
        setOpen(false);
        router.push(href);
      }
    } catch {
      setError("Connection lost. Retry the action.");
    } finally {
      setBusy("");
    }
  };
  const content = (
    <>
      <div className="notification-heading">
        <h2>Notifications</h2>
        {feed.unseen > 0 && (
          <button
            type="button"
            className="text-link"
            disabled={!!busy}
            onClick={() => void update("notifications-seen")}
          >
            <CheckCheck size={16} />
            Mark all seen
          </button>
        )}
        {!fullPage && (
          <button
            type="button"
            className="icon-button"
            aria-label="Close notifications"
            onClick={() => {
              setOpen(false);
              bell.current?.focus();
            }}
          >
            <X size={18} />
          </button>
        )}
      </div>
      <nav className="inbox-tabs" aria-label="Notification status">
        {(["all", "unseen", "seen"] as View[]).map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={view === status}
            onClick={() => {
              setView(status);
              setPage(1);
            }}
          >
            {status[0].toUpperCase() + status.slice(1)}{" "}
            <span>{feed[status]}</span>
          </button>
        ))}
      </nav>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div className="notification-list" aria-busy={!!busy}>
        {feed.items.map((item) => (
          <article
            className={`notification-item ${item.seen ? "seen" : "unseen"}`}
            key={item.id}
            data-notification-id={item.id}
          >
            <span className="notification-state-dot" aria-hidden="true" />
            <div className="notification-item-body">
              <div className="notification-item-heading">
                <strong>{item.title}</strong>
                <span>{item.seen ? "Seen" : "Unseen"}</span>
              </div>
              <small>
                {item.pump} · <ShortDate at={item.at} /> ·{" "}
                <ShortDate at={item.at} time />
              </small>
              <p>{item.text}</p>
              {item.state && (
                <small className="notification-approval-state">
                  {item.state}
                </small>
              )}
              <div className="notification-actions">
                {item.href && (
                  <button
                    type="button"
                    className="text-link"
                    disabled={!!busy}
                    onClick={() =>
                      void update("notification-seen", item.id, item.href)
                    }
                  >
                    {item.state === "Pending approval"
                      ? "Review approval"
                      : "View record"}{" "}
                    →
                  </button>
                )}
                <button
                  type="button"
                  className="text-link"
                  disabled={!!busy}
                  onClick={() =>
                    void update(
                      item.seen ? "notification-unseen" : "notification-seen",
                      item.id,
                    )
                  }
                >
                  {item.seen ? <EyeOff size={14} /> : <Eye size={14} />}Mark{" "}
                  {item.seen ? "unseen" : "seen"}
                </button>
              </div>
            </div>
          </article>
        ))}
        {!feed.items.length && (
          <div className="inbox-empty">
            <Bell size={26} />
            <strong>
              {view === "unseen"
                ? "No unseen notifications"
                : view === "seen"
                  ? "No seen notifications"
                  : "No notifications"}
            </strong>
          </div>
        )}
      </div>
      {fullPage && feed.pages > 1 && (
        <div className="notification-pagination">
          <button
            type="button"
            className="secondary"
            disabled={feed.page <= 1}
            onClick={() => setPage(feed.page - 1)}
          >
            <ChevronLeft size={16} />
            Previous
          </button>
          <span>
            Page {feed.page} of {feed.pages}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={feed.page >= feed.pages}
            onClick={() => setPage(feed.page + 1)}
          >
            Next
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      {!fullPage && (
        <Link
          className="notification-footer"
          href="/notifications"
          onClick={() => setOpen(false)}
        >
          View all notifications →
        </Link>
      )}
    </>
  );
  if (fullPage)
    return (
      <section className="panel notification-inbox" ref={root}>
        {content}
      </section>
    );
  return (
    <div className="notification-bell" ref={root}>
      <button
        ref={bell}
        type="button"
        className="icon-button notification-trigger"
        aria-label={`Notifications, ${feed.unseen} unseen`}
        aria-expanded={open}
        aria-controls="notification-popover"
        onClick={() => {
          setOpen(!open);
          if (!open) void refresh();
        }}
      >
        <Bell size={20} />
        {feed.unseen > 0 && (
          <span className="notification-count" aria-hidden="true">
            {feed.unseen > 99 ? "99+" : feed.unseen}
          </span>
        )}
      </button>
      {open && (
        <section
          id="notification-popover"
          className="notification-popover"
          aria-label="Notifications"
        >
          {content}
        </section>
      )}
    </div>
  );
}

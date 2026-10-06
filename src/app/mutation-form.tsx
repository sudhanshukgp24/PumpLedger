"use client";
import { clientId } from "@/lib/client-id";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { enqueue, loadQueue, OFFLINE_ACTIONS } from "@/lib/offline";
import { command } from "./actions";
export default function MutationForm({
  action,
  back,
  request,
  children,
  className,
  scope,
}: {
  action: string;
  back: string;
  request: string;
  children: React.ReactNode;
  className?: string;
  scope: string;
}) {
  const [error, setError] = useState(""),
    [pending, start] = useTransition();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const requestId = useRef(request);
  const capturedAt = useRef("");
  const [draft, setDraft] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [, setRequestVersion] = useState(0);
  useEffect(() => {
    const update = () => {
      if (
        loadQueue().some(
          (e) =>
            e.id === requestId.current &&
            e.scope === scope &&
            e.status === "accepted",
        )
      ) {
        requestId.current = clientId();
        capturedAt.current = "";
        setRequestVersion((v) => v + 1);
      }
    };
    window.addEventListener("pump-queue-change", update);
    return () => window.removeEventListener("pump-queue-change", update);
  }, [scope]);
  const draftKey = () =>
    `pump-draft:${scope}:${back}:${action}:` +
    ["shift", "nozzle", "operator"]
      .map(
        (k) =>
          (form.current?.elements.namedItem(k) as HTMLInputElement)?.value ??
          "",
      )
      .join(":");
  return (
    <form
      method="post"
      inert={!ready}
      data-ready={ready}
      ref={form}
      className={className ?? "form-grid"}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const data = new FormData(e.currentTarget);
        capturedAt.current ||= new Date().toISOString();
        data.set("capturedAt", capturedAt.current);
        setError("");
        start(async () => {
          try {
            if (!navigator.onLine) {
              if (OFFLINE_ACTIONS.includes(action)) {
                enqueue(scope, action, back, data);
                setError(
                  "Captured on this device. Awaiting server validation when connected. This transaction is not yet posted.",
                );
              } else
                setError(
                  "This action requires an online connection. Your entered values are preserved.",
                );
              return;
            }
            const result = await command(data);
            if (result.error) setError(result.error);
            else {
              localStorage.removeItem(draftKey());
              requestId.current = clientId();
              capturedAt.current = "";
              form.current?.reset();
              router.push(result.path ?? back);
            }
          } catch {
            if (OFFLINE_ACTIONS.includes(action)) {
              try {
                enqueue(scope, action, back, data);
                setError(
                  "Connection interrupted. This capture is queued with its original transaction ID. It will be checked when the server returns.",
                );
                return;
              } catch {
                /* Photos remain in this form for an online retry. */
              }
            }
            setError(
              "Connection lost. Your entered values are preserved. Retry this same submission to avoid duplicate records.",
            );
          }
        });
      }}
    >
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="request" value={requestId.current} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="capturedScope" value={scope} />
      <fieldset disabled={pending}>{children}</fieldset>
      {pending && (
        <p role="status" className="form-status">
          Saving…
        </p>
      )}
      {error && (
        <div className="notice error form-error" role="alert">
          {error}
        </div>
      )}
      {["reading", "opening", "handover"].includes(action) && (
        <div className="draft-tools">
          <button
            type="button"
            className="text-link"
            onClick={() => {
              const entries = Object.fromEntries(new FormData(form.current!));
              delete entries.request;
              delete entries.attachment;
              localStorage.setItem(draftKey(), JSON.stringify(entries));
              setDraft(true);
            }}
          >
            Save local draft
          </button>
          <button
            type="button"
            className="text-link"
            onClick={() => {
              const saved = localStorage.getItem(draftKey());
              if (!saved) {
                setError("No draft saved for this form.");
                return;
              }
              for (const [key, value] of Object.entries(JSON.parse(saved))) {
                const input = form.current?.elements.namedItem(key);
                if (
                  input instanceof HTMLInputElement ||
                  input instanceof HTMLSelectElement ||
                  input instanceof HTMLTextAreaElement
                )
                  input.value = String(value);
              }
              setDraft(true);
            }}
          >
            Restore draft
          </button>
          {draft && <small>Draft saved on this device. Not submitted.</small>}
        </div>
      )}
    </form>
  );
}

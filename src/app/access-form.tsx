"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  registerWorkspace,
  setAccessPassword,
  issueAccessLink,
} from "./actions";
export default function AccessForm({
  kind,
  children,
}: {
  kind: "register" | "activate" | "link";
  children: React.ReactNode;
}) {
  const [error, setError] = useState(""),
    [link, setLink] = useState(""),
    [pending, start] = useTransition();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <form
      method="post"
      inert={!ready}
      className="form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError("");
        setLink("");
        start(async () => {
          try {
            const result =
              kind === "register"
                ? await registerWorkspace(data)
                : kind === "activate"
                  ? await setAccessPassword(data)
                  : await issueAccessLink(data);
            if (result.error) setError(result.error);
            else if ("link" in result && result.link)
              setLink(new URL(result.link, location.origin).href);
            else if ("path" in result && result.path) router.push(result.path);
          } catch {
            setError("Connection interrupted. Retry when connected.");
          }
        });
      }}
    >
      <fieldset disabled={pending}>{children}</fieldset>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {pending && <p role="status">Saving…</p>}
      {link && (
        <div className="notice success">
          <p>
            One-time password link · expires in 30 minutes. Share directly with
            this user.
          </p>
          <input aria-label="One-time access link" value={link} readOnly />
          <button
            className="secondary"
            type="button"
            onClick={async () => {
              if (navigator.clipboard) {
                await navigator.clipboard.writeText(link);
                return;
              }
              const input = document.querySelector<HTMLInputElement>(
                'input[aria-label="One-time access link"]',
              );
              input?.select();
              document.execCommand("copy");
            }}
          >
            Copy link
          </button>
        </div>
      )}
    </form>
  );
}

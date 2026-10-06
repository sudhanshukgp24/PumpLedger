"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ScanLine, ArrowUpRight, X } from "lucide-react";

export default function ReadingWorkspace({
  station,
  children,
}: {
  station: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const busy = () =>
    !!dialog.current?.querySelector("form > fieldset:disabled");
  const close = () => {
    if (!busy()) dialog.current?.close();
  };
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const workspace = dialog.current;
    const accepted = () => {
      setDraft(false);
      dialog.current?.close();
    };
    workspace?.addEventListener("reset", accepted, true);
    return () => {
      document.body.style.overflow = previous;
      workspace?.removeEventListener("reset", accepted, true);
    };
  }, [open]);
  return (
    <>
      <div className="capture-launch">
        <div className="capture-launch-icon">
          <ScanLine size={28} />
        </div>
        <div>
          <h2>Meter readings</h2>
        </div>
        <button
          className="primary"
          ref={trigger}
          disabled={!ready}
          onClick={() => {
            dialog.current?.showModal();
            dialog.current?.scrollTo({ top: 0, behavior: "instant" });
            setOpen(true);
            dialog.current
              ?.querySelector<HTMLElement>("[data-workspace-title]")
              ?.focus();
          }}
        >
          {draft ? "Resume reading" : "Add reading"}
          <ArrowUpRight size={17} />
        </button>
      </div>
      <dialog
        ref={dialog}
        className="capture-dialog"
        aria-labelledby="capture-title"
        onCancel={(e) => {
          if (busy()) e.preventDefault();
        }}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus();
        }}
        onInputCapture={() => setDraft(true)}
        onClickCapture={(e) => {
          if ((e.target as HTMLElement).closest("[data-nozzle-choice]"))
            setDraft(true);
        }}
      >
        <header className="capture-dialog-header">
          <div>
            <h2 id="capture-title" data-workspace-title tabIndex={-1}>
              Record meter reading
            </h2>
            <span className="capture-station">{station}</span>
          </div>
          <button
            type="button"
            className="capture-close"
            aria-label="Close reading workspace"
            onClick={close}
          >
            <X size={20} />
          </button>
        </header>
        <div className="capture-dialog-body">{children}</div>
      </dialog>
    </>
  );
}

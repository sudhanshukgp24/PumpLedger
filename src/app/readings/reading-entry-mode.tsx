"use client";
import { useState, type ReactNode } from "react";

export default function ReadingEntryMode({
  single,
  multiple,
}: {
  single: ReactNode;
  multiple: ReactNode;
}) {
  const [mode, setMode] = useState("single");
  const changeMode = (next: string, button: HTMLButtonElement) => {
    if (!button.closest("dialog")?.querySelector("form > fieldset:disabled"))
      setMode(next);
  };
  return (
    <>
      <div
        className="reading-entry-mode"
        role="group"
        aria-label="Reading entry mode"
      >
        <button
          type="button"
          aria-pressed={mode === "single"}
          onClick={(e) => changeMode("single", e.currentTarget)}
        >
          Single nozzle
        </button>
        <button
          type="button"
          aria-pressed={mode === "multiple"}
          onClick={(e) => changeMode("multiple", e.currentTarget)}
        >
          Multiple nozzles
        </button>
      </div>
      <div hidden={mode !== "single"} inert={mode !== "single"}>
        {single}
      </div>
      <div hidden={mode !== "multiple"} inert={mode !== "multiple"}>
        {multiple}
      </div>
    </>
  );
}

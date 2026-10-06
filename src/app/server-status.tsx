"use client";
import { useEffect, useState } from "react";
export default function ServerStatus() {
  const [state, setState] = useState<"checking" | "up" | "down">("checking");
  useEffect(() => {
    let stopped = false,
      wasUp = false;
    const probe = async () => {
      try {
        const response = await fetch("/api/health", {
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        const up = response.ok;
        if (stopped) return;
        setState(up ? "up" : "down");
        if (up && !wasUp) window.dispatchEvent(new Event("pump-server-online"));
        wasUp = up;
      } catch {
        if (!stopped) {
          setState("down");
          wasUp = false;
        }
      }
    };
    void probe();
    const timer = setInterval(() => void probe(), 30000);
    const online = () => void probe();
    window.addEventListener("online", online);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("online", online);
    };
  }, []);
  return (
    <span className="top-status">
      <i
        className="dot"
        style={state === "down" ? { background: "#b44533" } : undefined}
      />
      {state === "up"
        ? "Server available"
        : state === "down"
          ? "Server unavailable"
          : "Checking connection"}
    </span>
  );
}

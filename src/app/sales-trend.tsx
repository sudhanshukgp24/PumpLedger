"use client";

import { useState } from "react";
import { rupees, normalizeDateLabel } from "@/lib/domain";

export default function SalesTrend({
  days,
}: {
  days: { date: string; sale: number }[];
}) {
  const [selected, select] = useState(days.length - 1);
  const maximum = Math.max(100, ...days.map((day) => day.sale));
  const tick = Math.ceil(maximum / 10000) * 10000;
  const day = days[selected] ?? days.at(-1)!;
  // Keep compact labels identical across Node, Chromium and Android ICU versions.
  const axis = (amount: number) => {
    const value = amount / 100;
    const [divisor, suffix] =
      value >= 10000000
        ? [10000000, "Cr"]
        : value >= 100000
          ? [100000, "L"]
          : value >= 1000
            ? [1000, "K"]
            : [1, ""];
    return `₹${(value / Number(divisor)).toFixed(1).replace(/\.0$/, "")}${suffix}`;
  };
  const total = days.reduce((sum, day) => sum + day.sale, 0);
  const label = (date: string) =>
    normalizeDateLabel(
      new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        timeZone: "Asia/Kolkata",
      }).format(new Date(`${date}T12:00:00+05:30`)),
    );
  return (
    <div className="sales-trend">
      <div className="trend-summary">
        <div>
          <span>{label(day.date)} · recorded sales</span>
          <strong data-testid="daily-selected-sale">{rupees(day.sale)}</strong>
        </div>
        <small>
          7-day total <b>{rupees(total)}</b>
        </small>
      </div>
      <div className="trend-chart">
        <div className="trend-axis" aria-hidden="true">
          <span>{axis(tick)}</span>
          <span>{axis(tick / 2)}</span>
          <span>₹0</span>
        </div>
        <div className="trend-bars">
          {days.map((entry, i) => (
            <button
              key={entry.date}
              type="button"
              className={selected === i ? "selected" : ""}
              aria-label={`${label(entry.date)} recorded sales ${rupees(entry.sale)}`}
              aria-pressed={selected === i}
              onClick={() => select(i)}
            >
              <div className="trend-bar-track">
                <span
                  className="trend-bar"
                  style={{
                    height: `${(entry.sale / tick) * 100}%`,
                  }}
                />
              </div>
              <small>{label(entry.date)}</small>
            </button>
          ))}
        </div>
      </div>
      <p className="trend-caption">
        Observed business dates · IST · today may be incomplete. Select a day
        for its total.
      </p>
    </div>
  );
}

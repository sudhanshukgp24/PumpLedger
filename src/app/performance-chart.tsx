"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { compactRupees, rupees } from "@/lib/domain";

export type ChartBucket = {
  date: string;
  from: string;
  to: string;
  label: string;
  sale: number;
};
export default function PerformanceChart({
  buckets,
  label,
}: {
  buckets: ChartBucket[];
  label: string;
}) {
  const [selected, setSelected] = useState(() =>
    Math.max(
      0,
      buckets.findLastIndex((b) => b.sale > 0),
    ),
  );
  const bars = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = bars.current;
    const button = container?.children[selected] as
      HTMLButtonElement | undefined;
    if (container && button)
      container.scrollLeft +=
        button.getBoundingClientRect().left -
        container.getBoundingClientRect().left -
        container.clientWidth / 2 +
        button.clientWidth / 2;
  }, [selected]);
  const active = buckets[Math.min(selected, buckets.length - 1)],
    maximum = Math.max(1, ...buckets.map((b) => b.sale));
  if (!active)
    return <p className="empty-cell">No valid reporting period selected.</p>;
  const total = buckets.reduce((n, b) => n + b.sale, 0);
  return (
    <div className="performance-chart">
      <div className="performance-chart-summary">
        <div>
          <small>
            {active.label} ·{" "}
            {active.from === active.to
              ? active.from
              : `${active.from} → ${active.to}`}
          </small>
          <strong
            title={rupees(active.sale)}
            data-testid="period-selected-sale"
          >
            {compactRupees(active.sale)}
          </strong>
        </div>
        <span>
          {label} total <b title={rupees(total)}>{compactRupees(total)}</b>
        </span>
      </div>
      <div
        className="performance-bars"
        ref={bars}
        role="group"
        aria-label="Sales by business period"
      >
        {buckets.map((b, index) => (
          <button
            type="button"
            key={b.date}
            className={selected === index ? "selected" : ""}
            onClick={() => setSelected(index)}
            aria-pressed={selected === index}
            aria-label={`${b.label}: ${rupees(b.sale)}`}
            title={`${b.from} → ${b.to}: ${rupees(b.sale)}`}
          >
            <span className="performance-bar-track">
              <i
                style={{
                  height: `${Math.max(b.sale > 0 ? 3 : 0, (b.sale / maximum) * 100)}%`,
                }}
              />
            </span>
            <span>{b.label}</span>
          </button>
        ))}
      </div>
      <div className="performance-chart-footer">
        <small>
          Choose a bar for its amount. Zero means no recorded sales in that
          interval.
        </small>
        <Link
          href={`/reports?from=${active.from}&to=${active.to}`}
          className="text-link"
        >
          View records →
        </Link>
      </div>
    </div>
  );
}

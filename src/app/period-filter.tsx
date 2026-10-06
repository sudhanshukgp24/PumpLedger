import Link from "next/link";
import { CalendarDays } from "lucide-react";
import type { BusinessPeriod } from "@/lib/reporting";

export default function PeriodFilter({
  period: p,
  path,
  query = {},
}: {
  period: BusinessPeriod;
  path: string;
  query?: Record<string, string | undefined>;
}) {
  const href = (period: string) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (
        value &&
        !["period", "from", "to", "days", "error", "saved"].includes(key) &&
        !key.toLowerCase().includes("page")
      )
        params.set(key, value);
    params.set("period", period);
    return `${path}?${params}`;
  };
  return (
    <details
      className="period-filter compact-period"
      aria-label="Business date period"
      open={!!p.error}
    >
      <summary className="period-filter-heading">
        <CalendarDays size={17} aria-hidden="true" />
        <strong>{p.label}</strong>
        <span>
          {p.from} → {p.to} · IST · Change period
        </span>
      </summary>
      <div className="period-presets">
        {[
          ["today", "Today"],
          ["yesterday", "Yesterday"],
          ["7", "7 days"],
          ["30", "30 days"],
          ["90", "90 days"],
          ["365", "1 year"],
          ["fy", "Financial year"],
          ["all", "All history"],
        ].map(([value, label]) => (
          <Link
            prefetch={false}
            aria-current={p.preset === value ? "page" : undefined}
            className={p.preset === value ? "active" : ""}
            href={href(value)}
            key={value}
          >
            {label}
          </Link>
        ))}
      </div>
      <details
        className="custom-period"
        open={p.preset === "custom" || !!p.error}
      >
        <summary>Choose dates</summary>
        <form method="get" action={path} className="period-custom-form">
          <input type="hidden" name="period" value="custom" />
          {Object.entries(query)
            .filter(
              ([key, value]) =>
                value &&
                !["from", "to", "period", "days", "error", "saved"].includes(
                  key,
                ) &&
                !key.toLowerCase().includes("page"),
            )
            .map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
          <label>
            From business date
            <input type="date" name="from" defaultValue={p.from} required />
          </label>
          <label>
            To business date
            <input type="date" name="to" defaultValue={p.to} required />
          </label>
          <button className="primary">Apply period</button>
        </form>
      </details>
      {p.error && (
        <p className="notice error" role="alert">
          {p.error}
        </p>
      )}
    </details>
  );
}

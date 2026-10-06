import Link from "next/link";
import { paginate } from "@/lib/pagination";

export default function HistoryPagination({
  pagination: p,
  path,
  parameter = "page",
  query = {},
}: {
  pagination: ReturnType<typeof paginate>;
  path: string;
  parameter?: string;
  query?: Record<string, string | undefined>;
}) {
  if (p.pages <= 1) return null;
  const href = (page: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value) params.set(key, value);
    params.set(parameter, String(page));
    return `${path}?${params}`;
  };
  return (
    <nav
      className="actions-row history-pagination"
      aria-label={`${parameter} history pages`}
    >
      <span className="muted">
        {p.start}–{p.end} of {p.total} · Page {p.page} of {p.pages}
      </span>
      {p.page > 1 && (
        <Link prefetch={false} className="secondary" href={href(p.page - 1)}>
          Previous
        </Link>
      )}
      {p.page < p.pages && (
        <Link prefetch={false} className="secondary" href={href(p.page + 1)}>
          Next
        </Link>
      )}
      <form method="get" action={path} className="actions-row">
        {Object.entries(query)
          .filter(([key, value]) => key !== parameter && value)
          .map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
        <label>
          Page{" "}
          <input
            aria-label={`${parameter} page number`}
            type="number"
            name={parameter}
            min={1}
            max={p.pages}
            defaultValue={p.page}
            style={{ width: "5rem" }}
          />
        </label>
        <button className="secondary">Go</button>
      </form>
    </nav>
  );
}

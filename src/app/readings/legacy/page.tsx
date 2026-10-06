import Link from "next/link";
import { pageData } from "@/lib/page-data";
import { rupees, ownShift, shiftTotals } from "@/lib/domain";
import { Shell, Notice, Form, Field, Badge } from "../../components";
export default async function Shifts({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { user, state: s } = await pageData([
    "owner",
    "supervisor",
    "operator",
    "accountant",
  ]);
  return (
    <Shell
      user={user}
      outlet={user.outlet === "all" ? "All pumps" : s.outlet}
      active="/readings"
    >
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">HISTORICAL OPERATIONS</span>
          <h1>Legacy reading sessions.</h1>
          <p>
            Review and finish records captured before employee shifts and
            readings were separated.
          </p>
        </div>
      </div>
      <section className="panel">
        <h2>Legacy session history</h2>
        <div className="list">
          {s.shifts
            .filter(
              (sh) =>
                user.role !== "operator" ||
                sh.lines.some((l) => l.operator === user.id),
            )
            .slice()
            .reverse()
            .map((sh) => (
              <Link
                className="shift-row"
                key={sh.id}
                href={`/readings/legacy/${sh.id}`}
              >
                <div>
                  <h3>{sh.name}</h3>
                  <small>
                    {sh.businessDate} ·{" "}
                    {s.outlets.find((o) => o.id === sh.outlet)?.name}
                  </small>
                </div>
                <Badge status={sh.status} />
                <strong>{rupees(shiftTotals(ownShift(sh, user)).sale)}</strong>
                <span>Open →</span>
              </Link>
            ))}
          {!s.shifts.length && (
            <p className="empty-cell">No historical reading sessions.</p>
          )}
        </div>
      </section>
    </Shell>
  );
}

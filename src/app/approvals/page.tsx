import Link from "next/link";
import { ClipboardCheck, ScanLine } from "lucide-react";
import { pageData } from "@/lib/page-data";
import { APPROVAL_SECTIONS, readingApprovalGroups } from "@/lib/approvals";
import { Shell, Notice } from "../components";
import ReadingApproval from "../readings/reading-approval";

export default async function Approvals({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; saved?: string; error?: string }>;
}) {
  const { user, organization, team } = await pageData(["owner"]);
  const query = await searchParams;
  const pending = readingApprovalGroups(organization.readings);
  const approved = readingApprovalGroups(organization.readings, "approved");
  const status = query.status === "approved" ? "approved" : "pending";
  const records = status === "pending" ? pending : approved;
  return (
    <Shell user={user} outlet={organization.outlet} active="/approvals">
      <Notice {...query} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">OWNER WORKSPACE</span>
          <h1>Approvals</h1>
          <p>All pumps · Operational approvals.</p>
        </div>
        <ClipboardCheck size={30} />
      </div>
      <nav className="approval-sections" aria-label="Approval sections">
        {APPROVAL_SECTIONS.map((section) => (
          <Link key={section.id} href="/approvals" aria-current="page">
            <ScanLine size={18} />
            {section.label}
            <span>{pending.length}</span>
          </Link>
        ))}
      </nav>
      <section className="panel">
        <div className="panel-heading">
          <h2>Reading approvals</h2>
          <nav className="inbox-tabs" aria-label="Approval status">
            <Link
              href="/approvals"
              aria-current={status === "pending" ? "page" : undefined}
            >
              Pending <span>{pending.length}</span>
            </Link>
            <Link
              href="/approvals?status=approved"
              aria-current={status === "approved" ? "page" : undefined}
            >
              Approved <span>{approved.length}</span>
            </Link>
          </nav>
        </div>
        {records.map((rows) => (
          <ReadingApproval
            key={rows[0].id}
            records={rows}
            user={user}
            team={team}
            back="/approvals"
            station={organization.outlets.find((o) => o.id === rows[0].outlet)}
          />
        ))}
        {!records.length && (
          <div className="inbox-empty">
            <ClipboardCheck size={28} />
            <strong>
              {status === "pending"
                ? "No pending reading approvals"
                : "No approved reading variances"}
            </strong>
          </div>
        )}
      </section>
    </Shell>
  );
}

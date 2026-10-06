import OfflineQueue from "../offline-queue";
import { requireUser } from "@/lib/auth";
import { readState } from "@/lib/store";
import { Shell, Form, Field, Notice } from "../components";
export default async function Settings({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const user = await requireUser();
  const s = readState(user.tenant, user.outlet);
  return (
    <Shell user={user} outlet={s.outlet} active="/settings">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR ACCOUNT</span>
          <h1>Account settings</h1>
          <p>
            {user.name} · {user.role}
          </p>
        </div>
      </div>
      <section className="panel">
        <h2>Change password</h2>
        <p>
          Changing your password ends all your active sessions. Sign in again
          using the new password.
        </p>
        <Form action="password" back="/settings">
          <Field
            label="New password (12+ characters)"
            name="password"
            type="password"
          />
          <button className="primary">Update password</button>
        </Form>
      </section>
      <section className="panel">
        <h2>Device drafts and submissions</h2>
        <OfflineQueue
          scope={`${user.tenant}:${user.outlet}:${user.id}`}
          expanded
        />
        <p>
          Reading and handover forms can save a draft on this device during an
          outage. Drafts are scoped to your organization, pump and user; they
          are never treated as posted. Offline submissions retain their
          transaction IDs and are validated when connected. Rejected captures
          remain available for review. Photos require an online upload.
        </p>
        <p className="muted">
          Use trusted devices. Drafts currently remain in browser storage until
          successfully submitted or explicitly cleared.
        </p>
      </section>
    </Shell>
  );
}

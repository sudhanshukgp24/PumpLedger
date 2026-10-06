import Link from "next/link";
import AccessForm from "../access-form";
export default async function Activate({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="public-page">
      <Link href="/welcome" className="brand">
        PumpLedger
      </Link>
      <section className="panel">
        <h1>Set password</h1>
        <p>Set your password using this one-time access link.</p>
        <AccessForm kind="activate">
          <input type="hidden" name="token" value={token ?? ""} />
          <label>
            New password
            <input
              name="password"
              type="password"
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            Confirm password
            <input
              name="confirmPassword"
              type="password"
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              required
            />
          </label>
          <button className="primary">Save password</button>
        </AccessForm>
      </section>
    </main>
  );
}

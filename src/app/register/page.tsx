import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import AccessForm from "../access-form";
import { registrationEnabled } from "@/lib/production";
export const dynamic = "force-dynamic";
export default async function Register() {
  if (!registrationEnabled()) redirect("/login");
  if (await currentUser()) redirect("/");
  return (
    <main className="public-page">
      <Link href="/welcome" className="brand">
        PumpLedger
      </Link>
      <section className="panel">
        <span className="eyebrow">YOUR OWN WORKSPACE</span>
        <h1>Create workspace</h1>
        <p>
          New organization and initial station. Additional stations available
          after setup.
        </p>
        <AccessForm kind="register">
          <label>
            Your name
            <input name="name" autoComplete="name" maxLength={100} required />
          </label>
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>
          <label>
            Organization name
            <input name="organization" maxLength={100} required />
          </label>
          <label>
            First station name
            <input name="station" maxLength={100} required />
          </label>
          <label>
            Password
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
          <label className="check">
            <input name="accept" type="checkbox" value="yes" required />I am
            authorized to create and manage this organization.
          </label>
          <button className="primary">Create workspace</button>
        </AccessForm>
        <p>
          <Link href="/login">Already have an account? Sign in →</Link>
        </p>
      </section>
    </main>
  );
}

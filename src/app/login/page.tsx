import Link from "next/link";
import Image from "next/image";
import { Fuel, ArrowRight, ShieldCheck } from "lucide-react";
import { login } from "../actions";
import { currentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { registrationEnabled } from "@/lib/production";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await currentUser()) redirect("/");
  const { error } = await searchParams;
  return (
    <div className="login">
      <div className="login-story">
        <div className="brand">
          <span className="brand-icon">
            <Fuel />
          </span>
          PumpLedger
        </div>
        <span className="eyebrow">STATION OPERATIONS</span>
        <h1>Fuel station operations</h1>
        <p>Readings, inventory, customer accounts and finance.</p>
        <div className="login-station-photo">
          <Image
            src="/images/station-forecourt-v1.webp"
            unoptimized
            alt=""
            fill
            sizes="(max-width: 700px) 1px, 500px"
            className="station-photo-image"
          />
        </div>
        <div className="login-proof">
          <ShieldCheck /> Role-based access and audit records.
        </div>
      </div>
      <div className="login-form">
        <span className="eyebrow">ACCOUNT ACCESS</span>
        <h2>Sign in</h2>
        <p className="muted">Workspace access.</p>
        {error && (
          <div className="notice error" role="alert">
            {error}
          </div>
        )}
        <form action={login}>
          <label>
            Email
            <input type="email" name="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              maxLength={128}
              required
            />
          </label>
          <button className="primary">
            Sign in <ArrowRight size={18} />
          </button>
        </form>
        {registrationEnabled() && (
          <p>
            <Link href="/register">Create workspace →</Link>
          </p>
        )}
        <p className="muted">
          Password reset: request an access link from your workspace owner.
        </p>
        <div className="login-links">
          <Link href="/welcome" prefetch={false}>
            Explore PumpLedger
          </Link>
          <Link href="/ios" prefetch={false}>
            Install on iPhone →
          </Link>
        </div>
      </div>
    </div>
  );
}

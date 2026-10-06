import Link from "next/link";
import StationScene from "../station-scene";
import { registrationEnabled } from "@/lib/production";
export const dynamic = "force-dynamic";
import {
  Fuel,
  ClipboardList,
  ShieldCheck,
  Building2,
  Wallet,
  Truck,
} from "lucide-react";
export default function Welcome() {
  const register = registrationEnabled();
  return (
    <main className="public-page">
      <nav className="public-nav">
        <Link className="brand" href="/welcome">
          <Fuel />
          PumpLedger
        </Link>
        <div className="actions-row">
          <Link href="/login" className="secondary">
            Sign in
          </Link>
          {register && (
            <Link href="/register" className="primary">
              Create workspace
            </Link>
          )}
        </div>
      </nav>
      <section className="public-hero">
        <div className="public-hero-copy">
          <span className="eyebrow">PUMPLEDGER</span>
          <h1>Fuel station operations</h1>
          <p>
            Station management, readings, inventory, accounts and collections.
          </p>
          <div className="actions-row">
            <Link className="primary" href={register ? "/register" : "/login"}>
              {register ? "Set up station →" : "Sign in →"}
            </Link>
            <Link className="secondary" href="/login">
              Open workspace
            </Link>
          </div>
          <div className="hero-footnote">
            <ShieldCheck size={16} /> Multi-station operations
          </div>
        </div>
        <StationScene />
      </section>
      <section className="module-grid">
        {[
          [
            Building2,
            "Stations",
            "Separate equipment, staff and records for every station.",
          ],
          [
            ClipboardList,
            "Shifts and readings",
            "Employee assignments, meter readings and payment posting.",
          ],
          [
            Wallet,
            "Customer accounts",
            "Prepaid balances, credit limits, receipts and fleet fueling.",
          ],
          [Fuel, "Tank stock", "Book stock and physical observations."],
          [
            ShieldCheck,
            "Access and audit",
            "Role permissions, recoverable corrections and audit history.",
          ],
          [
            Truck,
            "Delivery records",
            "Bowser loading, deliveries and invoices.",
          ],
        ].map(([Icon, title, description]) => {
          const I = Icon as typeof Fuel;
          return (
            <article className="panel" key={String(title)}>
              <I size={28} />
              <h2>{String(title)}</h2>
              <p>{String(description)}</p>
            </article>
          );
        })}
      </section>
      <section className="panel">
        <h2>Web and Android</h2>
        <Link className="text-link" href="/mobile">
          Android connection guide →
        </Link>
        <p>Web and Android share your station accounts and records.</p>
        <p>
          Record collections, manage account ledgers, import settlements and
          export accounting records.
        </p>
      </section>
      <footer className="public-nav">
        <span>PumpLedger · Station operations</span>
        <Link href={register ? "/register" : "/login"}>
          {register ? "Get started →" : "Sign in →"}
        </Link>
      </footer>
    </main>
  );
}

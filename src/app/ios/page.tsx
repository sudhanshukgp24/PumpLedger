import Link from "next/link";
import Image from "next/image";
import { Share, SquarePlus, ArrowRight } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Install on iPhone · PumpLedger" };

export default function IPhoneInstallation() {
  return (
    <main className="ios-install-page">
      <Link className="brand" href="/login">
        <Image
          src="/icons/apple-touch-icon.png"
          alt=""
          width={48}
          height={48}
        />
        PumpLedger
      </Link>
      <section className="ios-install-card">
        <span className="eyebrow">IPHONE & IPAD</span>
        <h1>Install PumpLedger</h1>
        <p className="muted">Add the station app to your Home Screen.</p>
        <ol className="ios-install-steps">
          <li>
            <span className="ios-step-number">1</span>
            <div>
              <h2>Open in Safari</h2>
              <p>Open this page in Safari on your iPhone or iPad.</p>
            </div>
          </li>
          <li>
            <span className="ios-step-number">2</span>
            <div>
              <h2>
                <Share size={20} /> Share
              </h2>
              <p>Tap Share in the Safari menu or toolbar.</p>
            </div>
          </li>
          <li>
            <span className="ios-step-number">3</span>
            <div>
              <h2>
                <SquarePlus size={20} /> Add to Home Screen
              </h2>
              <p>Keep “Open as Web App” enabled, if shown. Tap Add.</p>
            </div>
          </li>
          <li>
            <span className="ios-step-number">4</span>
            <div>
              <h2>Open PumpLedger</h2>
              <p>
                Launch the Home Screen app and sign in with your station
                account.
              </p>
            </div>
          </li>
        </ol>
        <div className="ios-install-actions">
          <Link href="/login" className="primary">
            Sign in <ArrowRight size={18} />
          </Link>
          <Link href="/mobile">Android app</Link>
        </div>
        <p className="ios-install-note">
          Internet connection required. This is the installed web app.
        </p>
      </section>
    </main>
  );
}

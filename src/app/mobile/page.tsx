import Link from "next/link";
import { networkInterfaces } from "node:os";
import { publicOrigin } from "@/lib/production";
export const dynamic = "force-dynamic";
export default function Mobile() {
  if (process.env.NODE_ENV === "production") {
    const origin = publicOrigin();
    return (
      <main className="public-page">
        <Link className="brand" href="/welcome">
          PumpLedger
        </Link>
        <section className="panel">
          <p>
            <Link href="/ios">Install on iPhone or iPad →</Link>
          </p>
          <h1>Android app</h1>
          <p>Use your station account on web and Android.</p>
          <ol>
            <li>Sign in using your station account.</li>
            <li>Download and install the Android app.</li>
            <li>Sign in to access your station.</li>
          </ol>
          {origin && (
            <p>
              Station server: <code>{origin}</code>
            </p>
          )}
          {process.env.PUMP_ANDROID_APK ? (
            <a href="/api/android" className="primary">
              Download Android app
            </a>
          ) : (
            <p>Contact your workspace owner for the Android app.</p>
          )}
          <p>
            <Link href="/login">Sign in →</Link>
          </p>
        </section>
      </main>
    );
  }
  const addresses = Object.values(networkInterfaces())
    .flatMap((items) => items ?? [])
    .filter((x) => x.family === "IPv4" && !x.internal)
    .map((x) => `http://${x.address}:3002`);
  return (
    <main className="public-page">
      <Link className="brand" href="/welcome">
        PumpLedger
      </Link>
      <section className="panel">
        <p>
          <Link href="/ios">Install on iPhone or iPad →</Link>
        </p>
        <h1>Android connection</h1>
        <p>
          The Android app and web app share the same local server, accounts and
          station records.
        </p>
        <ol>
          <li>
            Start the computer server with <code>npm run dev:lan</code>.
          </li>
          <li>Install the local Android APK on your phone.</li>
          <li>Connect the phone and computer to the same Wi-Fi.</li>
          <li>
            Open the app, tap Server and enter your computer address below.
          </li>
          <li>Sign in with your existing station account.</li>
        </ol>
        {addresses.length > 0 && (
          <>
            <h2>Computer addresses</h2>
            <p>
              Choose the Wi-Fi/LAN address reachable from your phone. VPN
              addresses may not be reachable.
            </p>
            {addresses.map((address) => (
              <p key={address}>
                <code>{address}</code>
              </p>
            ))}
          </>
        )}
        <p>
          Android emulator address: <code>http://10.0.2.2:3002</code>
        </p>
        <p>
          The app can attach gallery images or use the camera for reading
          evidence. Reports download to the device Downloads folder.
        </p>
        <a href="/api/android" className="primary">
          Download local APK
        </a>
        <p className="muted">
          This is a local development build. A hosted release will use HTTPS and
          release signing.
        </p>
      </section>
    </main>
  );
}

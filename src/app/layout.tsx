import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./visual.css";
import "./experience.css";
import "./operations.css";
import "./enterprise.css";
import "./ios.css";
export const metadata: Metadata = {
  title: "Pump Ledger · Station operations",
  description:
    "A connected workspace for fuel station teams, readings, stock and finances.",
  applicationName: "PumpLedger",
  appleWebApp: {
    capable: true,
    title: "PumpLedger",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icons/pumpledger.svg",
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180" },
  },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f7f9fc",
  colorScheme: "light",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

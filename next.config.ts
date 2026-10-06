import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";
const config: NextConfig = {
  allowedDevOrigins: [
    "10.0.2.2",
    "127.0.0.1",
    ...(process.env.NODE_ENV === "production"
      ? []
      : Object.values(networkInterfaces()).flatMap((entries) =>
          (entries ?? [])
            .filter((entry) => entry.family === "IPv4" && !entry.internal)
            .map((entry) => entry.address),
        )),
  ],
  distDir: process.env.PUMP_BUILD_DIR || ".next",
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
          },
        ],
      },
    ];
  },
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};
export default config;

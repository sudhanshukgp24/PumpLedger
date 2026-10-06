import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "PumpLedger · Station operations",
    short_name: "PumpLedger",
    description: "Fuel station readings, inventory, accounts and finance.",
    start_url: "/login",
    scope: "/",
    display: "standalone",
    background_color: "#f7f9fc",
    theme_color: "#f7f9fc",
    lang: "en-IN",
    icons: [
      {
        src: "/icons/pumpledger-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/pumpledger-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}

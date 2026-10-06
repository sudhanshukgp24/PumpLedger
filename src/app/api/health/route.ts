import { db } from "@/lib/store";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    db.prepare("SELECT 1").get();
    return Response.json(
      { status: "ok", version: "0.3.0", at: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

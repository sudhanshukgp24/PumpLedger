import { currentUser } from "@/lib/auth";
import { db } from "@/lib/store";
export async function GET(request: Request) {
  const a = await currentUser();
  if (!a) return new Response("Sign in required", { status: 401 });
  if (["fleet", "customer"].includes(a.role))
    return new Response("Not found", { status: 404 });
  const id = new URL(request.url).searchParams.get("id");
  const row = db
    .prepare("SELECT * FROM media WHERE id=? AND tenant=?")
    .get(id ?? "", a.tenant);
  if (
    !row ||
    (a.role !== "owner" && !a.outlets?.includes(String(row.outlet))) ||
    (a.role === "operator" && row.operator !== a.id)
  )
    return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.bytes as Uint8Array), {
    headers: {
      "Content-Type": String(row.mime),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

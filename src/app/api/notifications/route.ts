import { currentUser } from "@/lib/auth";
import { readState } from "@/lib/store";
import { notificationFeed } from "@/lib/notifications";
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return new Response("Sign in required", { status: 401 });
  if (user.role !== "owner")
    return new Response("Owner access required", { status: 403 });
  const url = new URL(request.url);
  return Response.json(
    notificationFeed(
      readState(user.tenant),
      user,
      url.searchParams.get("view") ?? "all",
      Number(url.searchParams.get("page") ?? 1),
      url.searchParams.get("compact") === "1" ? 6 : 20,
    ),
    { headers: { "Cache-Control": "no-store" } },
  );
}

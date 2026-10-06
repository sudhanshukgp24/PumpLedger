import { cookies } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createHash } from "node:crypto";
import { db, actorRow, readState } from "./store";
import type { Actor } from "./domain";
export const digest = (t: string) =>
  createHash("sha256").update(t).digest("hex");
// Scoped to one request. New requests recheck sessions and station grants;
// mutations also assert the trusted actor immediately before writing.
export const currentUser = cache(
  async function currentUser(): Promise<Actor | null> {
    const c = await cookies(),
      token = c.get("pump-session")?.value;
    if (!token) return null;
    const row = db
      .prepare(
        "SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=? AND expires>? AND users.active=1",
      )
      .get(digest(token), Date.now());
    if (!row) return null;
    const a = actorRow(row);
    const s = readState(a.tenant);
    const chosen = c.get("pump-outlet")?.value;
    const allowed =
      a.role === "owner"
        ? s.outlets.map((o) => o.id)
        : (a.outlets ?? []).filter((id) => s.outlets.some((o) => o.id === id));
    if (!allowed.length) return null;
    a.outlet =
      chosen === "all" && a.role === "owner"
        ? "all"
        : chosen && allowed.includes(chosen)
          ? chosen
          : (allowed.find(
              (id) => s.outlets.find((o) => o.id === id)?.active !== false,
            ) ?? allowed[0]);
    return a;
  },
);
export async function requireUser() {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}
export async function staffUser() {
  const a = await requireUser();
  if (a.role === "fleet") redirect("/portal");
  if (a.role === "customer") redirect("/my-rewards");
  return a;
}

import { randomBytes, createHash } from "node:crypto";
import { db } from "./store";
import { createWorkspace } from "./onboarding";

export function ownerActivation(email: string) {
  const user = db
    .prepare(
      "SELECT id,tenant,name FROM users WHERE email=? AND role='owner' AND active=1",
    )
    .get(email.trim().toLowerCase());
  if (!user) throw new Error("Active owner not found.");
  const token = randomBytes(32).toString("hex"),
    expires = Date.now() + 86400000;
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "UPDATE access_links SET used_at=? WHERE user_id=? AND used_at IS NULL",
    ).run(new Date().toISOString(), String(user.id));
    db.prepare(
      "INSERT INTO access_links(token,user_id,expires,created_by) VALUES(?,?,?,?)",
    ).run(
      createHash("sha256").update(token).digest("hex"),
      String(user.id),
      expires,
      String(user.id),
    );
    // Recovery also ends current sessions; an old session cannot survive an administrator reset.
    db.prepare("DELETE FROM sessions WHERE user_id=?").run(String(user.id));
    db.prepare(
      "INSERT INTO audit(tenant,actor,action,at,detail) VALUES(?,?,?,?,?)",
    ).run(
      String(user.tenant),
      String(user.id),
      "owner-activation-issued",
      new Date().toISOString(),
      JSON.stringify({ by: user.name, outlet: "main" }),
    );
    db.exec("COMMIT");
    return { token, expires: new Date(expires).toISOString() };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function provisionPilot(input: Record<string, unknown>) {
  if (Number(db.prepare("SELECT count(*) n FROM tenants").get()!.n))
    throw new Error(
      "Pilot initialization requires an empty database. Existing workspaces and demo data must not be overwritten.",
    );
  const secret = randomBytes(32).toString("base64url");
  const workspace = createWorkspace({
    name: input.ownerName,
    email: input.ownerEmail,
    organization: input.organization,
    station: input.stationName,
    password: secret,
    confirmPassword: secret,
    accept: "yes",
  });
  return { ...workspace, ...ownerActivation(String(input.ownerEmail)) };
}

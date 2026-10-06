import { randomUUID, createHash, randomBytes } from "node:crypto";
import {
  db,
  hashPassword,
  createTenant,
  readState,
  assertActor,
} from "./store";
import { emptyState, type Actor } from "./domain";
export function validatePassword(value: unknown) {
  const password = String(value ?? "");
  if (password.length < 12 || password.length > 128)
    throw new Error("Use a password of 12 to 128 characters.");
  return password;
}
export function createWorkspace(input: Record<string, unknown>) {
  const email = String(input.email ?? "")
      .trim()
      .toLowerCase(),
    name = String(input.name ?? "").trim(),
    organization = String(input.organization ?? "").trim(),
    station = String(input.station ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    throw new Error("Enter a valid email.");
  for (const [label, value] of [
    ["Your name", name],
    ["Organization", organization],
    ["Station name", station],
  ])
    if (!value || value.length > 100)
      throw new Error(
        `${label} is required and must be at most 100 characters.`,
      );
  const password = validatePassword(input.password);
  if (password !== input.confirmPassword)
    throw new Error("Passwords do not match.");
  if (input.accept !== "yes")
    throw new Error(
      "Confirm that you are authorized to create this workspace.",
    );
  const tenant = randomUUID(),
    user = randomUUID();
  db.exec("BEGIN IMMEDIATE");
  try {
    if (db.prepare("SELECT id FROM users WHERE email=?").get(email))
      throw new Error(
        "This email is already registered. Sign in or contact your workspace owner.",
      );
    const state = emptyState();
    state.name = organization;
    state.outlet = station;
    state.outlets[0] = { id: "main", name: station, active: true, revision: 0 };
    createTenant(tenant, state);
    db.prepare(
      "INSERT INTO users(id,tenant,name,role,email,password) VALUES(?,?,?,?,?,?)",
    ).run(user, tenant, name, "owner", email, hashPassword(password));
    db.prepare(
      "INSERT INTO audit(tenant,actor,action,at,detail) VALUES(?,?,?,?,?)",
    ).run(
      tenant,
      user,
      "workspace-created",
      new Date().toISOString(),
      JSON.stringify({ by: name, outlet: "main", organization, station }),
    );
    db.exec("COMMIT");
    return { tenant, user };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function setupChecklist(actor: Actor) {
  const s = readState(actor.tenant, actor.outlet);
  const pump = s.outlets.find((x) => x.id === (actor.outlet ?? "main")),
    staff = db
      .prepare(
        "SELECT outlets FROM users WHERE tenant=? AND role='operator' AND active=1",
      )
      .all(actor.tenant);
  return [
    {
      title: "Station details",
      done: !!(
        pump?.name &&
        pump.address &&
        pump.city &&
        pump.state &&
        pump.pincode
      ),
      href: "/setup",
      description:
        "Add your address, city, state, pincode and contact details.",
    },
    {
      title: "Products and prices",
      done: s.products.length > 0 && s.products.every((p) => p.price > 0),
      href: "/setup",
      description: "Configure the fuels you sell and their opening prices.",
    },
    {
      title: "Equipment and stock",
      done:
        s.nozzles.length > 0 &&
        s.nozzles.every(
          (n) =>
            n.tank || s.products.find((p) => p.id === n.product)?.unit === "kg",
        ),
      href: "/setup",
      description:
        "Add tanks, opening stock and nozzles with actual totalizer references.",
    },
    {
      title: "Operator access",
      done: staff.some((u) =>
        (JSON.parse(String(u.outlets)) as string[]).includes(
          actor.outlet ?? "main",
        ),
      ),
      href: "/setup",
      description: "Create an operator and grant access to this station.",
    },
    {
      title: "First employee shift",
      done: s.employeeShifts.length > 0,
      href: "/shifts",
      description:
        "Assign employees to a station schedule independently of sales.",
    },
    {
      title: "First reading and payments",
      done: s.readings.length > 0,
      href: "/readings",
      description:
        "Post a manager reading with matching cash, digital and customer-credit payments.",
    },
  ];
}
export function workspaceChecklist(actor: Actor) {
  return [
    {
      title: "Workspace created",
      done: true,
      href: "/settings",
      description:
        "Your organization, station workspace and owner account are ready.",
    },
    ...setupChecklist(actor),
  ];
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export function createAccessLink(actor: Actor, userId: string) {
  assertActor(actor);
  if (actor.role !== "owner") throw new Error("Owner access required.");
  const user = db
    .prepare("SELECT id FROM users WHERE tenant=? AND id=? AND active=1")
    .get(actor.tenant, userId);
  if (!user || userId === actor.id)
    throw new Error("Choose another active workspace user.");
  const token = randomBytes(32).toString("hex");
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "UPDATE access_links SET used_at=? WHERE user_id=? AND used_at IS NULL",
    ).run(new Date().toISOString(), userId);
    db.prepare(
      "INSERT INTO access_links(token,user_id,expires,created_by) VALUES(?,?,?,?)",
    ).run(digest(token), userId, Date.now() + 30 * 60000, actor.id);
    db.prepare(
      "INSERT INTO audit(tenant,actor,action,at,detail) VALUES(?,?,?,?,?)",
    ).run(
      actor.tenant,
      actor.id,
      "password-link-issued",
      new Date().toISOString(),
      JSON.stringify({ outlet: actor.outlet, forUser: userId }),
    );
    db.exec("COMMIT");
    return token;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function acceptAccessLink(
  token: string,
  passwordInput: unknown,
  confirm: unknown,
) {
  const password = validatePassword(passwordInput);
  if (password !== confirm) throw new Error("Passwords do not match.");
  if (!/^[a-f0-9]{64}$/.test(token))
    throw new Error(
      "This link is invalid or expired. Ask your owner for a new link.",
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare(
        "SELECT access_links.*,users.active,users.tenant FROM access_links JOIN users ON users.id=access_links.user_id WHERE token=? AND used_at IS NULL AND expires>? AND users.active=1",
      )
      .get(digest(token), Date.now());
    if (!row)
      throw new Error(
        "This link is invalid or expired. Ask your owner for a new link.",
      );
    db.prepare("UPDATE users SET password=? WHERE id=?").run(
      hashPassword(password),
      String(row.user_id),
    );
    db.prepare(
      "UPDATE access_links SET used_at=? WHERE user_id=? AND used_at IS NULL",
    ).run(new Date().toISOString(), String(row.user_id));
    db.prepare("DELETE FROM sessions WHERE user_id=?").run(String(row.user_id));
    db.prepare(
      "INSERT INTO audit(tenant,actor,action,at,detail) VALUES(?,?,?,?,?)",
    ).run(
      String(row.tenant),
      String(row.user_id),
      "password-link-accepted",
      new Date().toISOString(),
      JSON.stringify({ forUser: row.user_id }),
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

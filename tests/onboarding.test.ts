import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const temp = mkdtempSync(join(tmpdir(), "pump-launch-"));
process.env.PUMP_LEDGER_DB = join(temp, "test.sqlite");
const { db, users, readState, checkPassword } =
  await import("../src/lib/store");
const { createWorkspace, createAccessLink, acceptAccessLink, setupChecklist } =
  await import("../src/lib/onboarding");
const { execute } = await import("../src/lib/service");
const input = {
  email: "owner@launch.test",
  name: "Owner",
  organization: "New Company",
  station: "First Station",
  password: "strong-password-123",
  confirmPassword: "strong-password-123",
  accept: "yes",
};
test("new workspace creation is isolated, empty and fully transactional", () => {
  assert.throws(
    () => createWorkspace({ ...input, confirmPassword: "wrong" }),
    /do not match/,
  );
  assert.equal(db.prepare("SELECT count(*) AS n FROM tenants").get()!.n, 0);
  const workspace = createWorkspace(input),
    state = readState(workspace.tenant);
  assert.equal(state.name, "New Company");
  assert.equal(state.outlets[0].name, "First Station");
  assert.equal(state.shifts.length, 0);
  assert.equal(state.nozzles.length, 0);
  const owner = users(workspace.tenant)[0];
  assert.equal(owner.role, "owner");
  assert.equal(
    setupChecklist({ ...owner, outlet: "main" }).filter((step) => step.done)
      .length,
    0,
  );
  assert.throws(() => createWorkspace(input), /already registered/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM tenants").get()!.n, 1);
});
test("one-time access links are scoped, hashed, expiring and revoke all sessions", () => {
  const workspace = createWorkspace({ ...input, email: "other@launch.test" }),
    owner = { ...users(workspace.tenant)[0], outlet: "main" };
  execute(owner, "staff", {
    name: "Operator",
    email: "operator@launch.test",
    password: "initial-password-123",
    role: "operator",
  });
  const staff = users(workspace.tenant).find((u) => u.role === "operator")!;
  db.prepare("INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)").run(
    "session",
    staff.id,
    Date.now() + 100000,
  );
  assert.throws(() => createAccessLink(staff, owner.id), /Owner/);
  const first = createAccessLink(owner, staff.id),
    second = createAccessLink(owner, staff.id);
  assert.equal(
    db.prepare("SELECT token FROM access_links WHERE token=?").get(second),
    undefined,
  );
  assert.throws(
    () => acceptAccessLink(first, "new-password-123", "new-password-123"),
    /invalid or expired/,
  );
  acceptAccessLink(second, "new-password-123", "new-password-123");
  const row = db
    .prepare("SELECT password FROM users WHERE id=?")
    .get(staff.id)!;
  assert.ok(checkPassword("new-password-123", String(row.password)));
  assert.equal(
    db
      .prepare("SELECT count(*) AS n FROM sessions WHERE user_id=?")
      .get(staff.id)!.n,
    0,
  );
  assert.throws(
    () => acceptAccessLink(second, "again-password-123", "again-password-123"),
    /invalid or expired/,
  );
  const third = createAccessLink(owner, staff.id);
  db.prepare("UPDATE access_links SET expires=0 WHERE user_id=?").run(staff.id);
  assert.throws(
    () => acceptAccessLink(third, "new-password-123", "new-password-123"),
    /expired/,
  );
});
after(() => {
  db.close();
  rmSync(temp, { recursive: true, force: true });
});

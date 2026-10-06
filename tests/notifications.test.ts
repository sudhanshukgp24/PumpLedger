import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const temp = mkdtempSync(join(tmpdir(), "pump-notifications-"));
process.env.PUMP_LEDGER_DB = join(temp, "test.sqlite");
const { db, createTenant, readState, mutate } =
  await import("../src/lib/store");
const { execute } = await import("../src/lib/service");
const { notificationFeed, notificationSeen } =
  await import("../src/lib/notifications");
const { readingApprovalGroups } = await import("../src/lib/approvals");
function fixture() {
  const tenant = randomUUID();
  createTenant(tenant);
  const actor = (role: "owner" | "supervisor") => ({
    id: randomUUID(),
    tenant,
    role,
    name: role,
    outlet: "main",
  });
  const owner = actor("owner"),
    otherOwner = actor("owner"),
    manager = actor("supervisor");
  for (const a of [owner, otherOwner, manager])
    db.prepare(
      "INSERT INTO users(id,tenant,name,role,email,password) VALUES(?,?,?,?,?,?)",
    ).run(a.id, tenant, a.name, a.role, a.id + "@test.local", "not-a-login");
  execute(owner, "add-outlet", { name: "Second station" });
  const station = readState(tenant).outlets[1].id;
  mutate(owner, "test-notifications", (s) => {
    s.alerts.push(
      {
        id: "one",
        outlet: "main",
        text: "Mismatch",
        at: "2026-10-05T01:00:00Z",
        read: false,
        seenBy: [],
        ownerOnly: true,
      },
      {
        id: "two",
        outlet: station,
        text: "Second station mismatch",
        at: "2026-10-05T02:00:00Z",
        read: false,
        seenBy: [],
        ownerOnly: true,
      },
      {
        id: "legacy",
        outlet: "main",
        text: "Legacy alert",
        at: "2026-10-05T00:00:00Z",
        read: true,
      },
    );
  });
  return { tenant, owner, otherOwner, manager, station };
}
test("seen/unseen and mark-all are durable per owner, tenant-scoped and independent of selected station", () => {
  const f = fixture();
  const allOwner = { ...f.owner, outlet: "all" };
  assert.equal(notificationFeed(readState(f.tenant), allOwner).unseen, 2);
  const input = { notification: "two", request: randomUUID() };
  execute(allOwner, "notification-seen", input);
  execute(allOwner, "notification-seen", input);
  let s = readState(f.tenant);
  assert.equal(notificationFeed(s, allOwner).unseen, 1);
  assert.equal(notificationFeed(s, f.otherOwner).unseen, 2);
  assert.equal(notificationFeed(s, allOwner, "seen").total, 2);
  assert.deepEqual(
    notificationFeed(s, allOwner, "unseen").items.map((n) => n.id),
    ["one"],
  );
  execute(allOwner, "notification-unseen", { notification: "two" });
  assert.equal(notificationFeed(readState(f.tenant), allOwner).unseen, 2);
  execute(allOwner, "notifications-seen", { request: randomUUID() });
  s = readState(f.tenant);
  assert.equal(notificationFeed(s, allOwner).unseen, 0);
  assert.equal(notificationFeed(s, f.otherOwner).unseen, 2);
  const foreign = fixture();
  assert.throws(
    () =>
      execute(foreign.owner, "notification-seen", {
        notification: "not-in-tenant",
      }),
    /not found/,
  );
  assert.throws(
    () => execute(f.manager, "notification-seen", { notification: "one" }),
    /owner access/,
  );
  assert.throws(
    () => execute(f.manager, "notifications-seen", {}),
    /owner access/,
  );
});
test("legacy seen status is preserved when one owner marks an old notification unseen", () => {
  const f = fixture();
  execute(f.owner, "notification-unseen", { notification: "legacy" });
  const s = readState(f.tenant),
    legacy = s.alerts.find((n) => n.id === "legacy")!;
  assert.equal(notificationSeen(legacy, f.owner.id), false);
  assert.equal(notificationSeen(legacy, f.otherOwner.id), true);
  assert.equal(notificationFeed(s, f.owner).all, 3);
  assert.equal(notificationFeed(s, f.owner, "all", 999, 1).page, 3);
});
test("central approval accepts only an owner and the actual station; seeing a notification never approves a reading", async () => {
  const f = fixture();
  const scopedOwner = { ...f.owner, outlet: f.station };
  execute(scopedOwner, "product", { name: "Petrol", price: "100", unit: "L" });
  let s = readState(f.tenant);
  const product = s.products.at(-1)!.id;
  execute(scopedOwner, "tank", {
    name: "Second tank",
    product,
    capacity: "10000",
    opening: "1000",
  });
  execute(scopedOwner, "nozzle", {
    name: "Petrol 1",
    tank: readState(f.tenant).tanks.at(-1)!.id,
    meter: "1000",
  });
  s = readState(f.tenant);
  const n = s.nozzles.at(-1)!;
  const { meterReference } = await import("../src/lib/station-readings");
  execute(scopedOwner, "station-reading", {
    nozzle: n.id,
    baseline: meterReference(s, n.id).key,
    closing: "1001",
    cash: "90",
    reference: "MISMATCH",
  });
  s = readState(f.tenant);
  const r = s.readings[0],
    alert = s.alerts.at(-1)!;
  execute({ ...f.owner, outlet: "all" }, "notification-seen", {
    notification: alert.id,
  });
  s = readState(f.tenant);
  assert.equal(s.readings[0].approval?.status, "pending");
  assert.equal(readingApprovalGroups(s.readings).length, 1);
  const i = {
    station: f.station,
    reading: r.id,
    revision: 0,
    note: "Verified",
    request: randomUUID(),
  };
  assert.throws(
    () => execute(f.manager, "station-reading-approve", i),
    /owner access/,
  );
  assert.throws(
    () =>
      execute(f.owner, "station-reading-approve", { ...i, station: "main" }),
    /not found/,
  );
  execute({ ...f.owner, outlet: "all" }, "station-reading-approve", i);
  execute({ ...f.owner, outlet: "all" }, "station-reading-approve", i);
  s = readState(f.tenant);
  assert.equal(readingApprovalGroups(s.readings).length, 0);
  assert.equal(readingApprovalGroups(s.readings, "approved").length, 1);
  assert.equal(s.readings[0].history.length, 1);
  assert.equal(notificationSeen(s.alerts.at(-1)!, f.owner.id), true);
  assert.equal(notificationSeen(s.alerts.at(-1)!, f.otherOwner.id), false);
  assert.equal(
    notificationFeed(s, f.owner).items.find((n) => n.id === alert.id)?.state,
    "Approved",
  );
});
after(() => {
  db.close();
  rmSync(temp, { recursive: true, force: true });
});

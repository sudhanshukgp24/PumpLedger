import { chromium, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const temp = mkdtempSync(join(tmpdir(), "pump-approvals-"));
process.env.PUMP_LEDGER_DB = join(temp, "test.sqlite");
const production = process.env.PUMP_APPROVALS_PRODUCTION === "1";
const env = {
  ...process.env,
  PUMP_BUILD_DIR: production ? ".next-build" : ".next-approvals-test",
  NEXT_TELEMETRY_DISABLED: "1",
};
const seeded = execFileSync(
  process.execPath,
  ["--import", "tsx", "scripts/demo.ts"],
  { env, encoding: "utf8" },
);
const password = (role: string) =>
  seeded.match(new RegExp(`${role}: ${role}@demo.local  password: (\\S+)`))![1];
const { readState, db, hashPassword } = await import("../src/lib/store");
const { execute } = await import("../src/lib/service");
const { meterReference } = await import("../src/lib/station-readings");
const owner = {
  id: "owner",
  tenant: "demo",
  role: "owner" as const,
  name: "Owner",
  outlet: "main",
};
execute(owner, "station-reading", {
  nozzle: "n1",
  baseline: meterReference(readState("demo"), "n1").key,
  closing: "124501",
  cash: "100",
  reference: "MAIN-VARIANCE",
});
execute(owner, "add-outlet", { name: "Second station" });
const station = readState("demo").outlets.at(-1)!.id;
const second = { ...owner, outlet: station };
execute(second, "product", { name: "Petrol", price: "100", unit: "L" });
execute(second, "tank", {
  name: "Second tank",
  product: readState("demo").products.at(-1)!.id,
  capacity: "10000",
  opening: "1000",
});
execute(second, "nozzle", {
  name: "Second Petrol 1",
  tank: readState("demo").tanks.at(-1)!.id,
  meter: "100",
});
const nozzle = readState("demo").nozzles.at(-1)!;
execute(second, "station-reading", {
  nozzle: nozzle.id,
  baseline: meterReference(readState("demo"), nozzle.id).key,
  closing: "1100",
  upi: "100010",
  reference: "SECOND-VARIANCE",
});
const secondOwnerPassword = randomBytes(18).toString("base64url");
db.prepare(
  "INSERT INTO users(id,tenant,name,role,email,password) VALUES(?,?,?,?,?,?)",
).run(
  "owner-two",
  "demo",
  "Second owner",
  "owner",
  "owner-two@demo.local",
  hashPassword(secondOwnerPassword),
);
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    production ? "start" : "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3106",
  ],
  { env, stdio: ["ignore", "pipe", "pipe"] },
);
let logs = "";
server.stdout?.on("data", (b) => (logs += b));
server.stderr?.on("data", (b) => (logs += b));
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
page.setDefaultTimeout(30000);
const base = "http://127.0.0.1:3106";
const artifacts = "artifacts/approvals";
mkdirSync(artifacts, { recursive: true });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const login = async (p: typeof page, email: string, secret: string) => {
  await p.goto(base + "/login");
  await p.getByLabel("Email", { exact: true }).fill(email);
  await p.getByLabel("Password", { exact: true }).fill(secret);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await p.waitForURL(base + "/");
};
try {
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error(logs);
    try {
      if ((await fetch(base + "/login")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  await login(page, "owner@demo.local", password("owner"));
  const bell = () => page.getByRole("button", { name: /^Notifications, / });
  await expect(bell()).toHaveAccessibleName("Notifications, 2 unseen");
  await page
    .getByRole("link", { name: /Approvals/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Approvals", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".reading-approval-card")).toHaveCount(2);
  await expect(
    page.getByRole("navigation", { name: "Approval sections" }),
  ).toContainText("Readings");
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Approvals overflow ${width}`,
    );
    await page.screenshot({
      path: `${artifacts}/pending-${width}.png`,
      fullPage: true,
    });
    await bell().click();
    await expect(page.locator(".notification-popover")).toBeVisible();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Bell overflow ${width}`,
    );
    await page.screenshot({ path: `${artifacts}/bell-${width}.png` });
    await page.keyboard.press("Escape");
    await expect(bell()).toBeFocused();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await bell().click();
  const first = page
    .locator(".notification-popover [data-notification-id]")
    .first();
  await first.getByRole("button", { name: "Mark seen", exact: true }).click();
  await expect(bell()).toHaveAccessibleName("Notifications, 1 unseen");
  assert.ok(
    readState("demo").readings.every((r) => r.approval?.status === "pending"),
  );
  await page.getByRole("link", { name: "View all notifications" }).click();
  await expect(
    page.getByRole("heading", { name: "Notifications", exact: true }).first(),
  ).toBeVisible();
  const inbox = page.locator(".notification-inbox");
  await inbox.getByRole("button", { name: "Unseen 1", exact: true }).click();
  await expect(inbox.locator("[data-notification-id]")).toHaveCount(1);
  await inbox.getByRole("button", { name: "Seen 1", exact: true }).click();
  await expect(
    inbox.getByRole("button", { name: "Mark unseen", exact: true }),
  ).toBeVisible();
  await inbox.getByRole("button", { name: "Mark unseen", exact: true }).click();
  await expect(bell()).toHaveAccessibleName("Notifications, 2 unseen");
  await inbox.getByRole("button", { name: "All 2", exact: true }).click();
  await inbox
    .getByRole("button", { name: "Mark all seen", exact: true })
    .click();
  await expect(bell()).toHaveAccessibleName("Notifications, 0 unseen");
  await page.reload();
  await expect(bell()).toHaveAccessibleName("Notifications, 0 unseen");
  await page.screenshot({
    path: `${artifacts}/notifications-desktop.png`,
    fullPage: true,
  });
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await login(otherPage, "owner-two@demo.local", secondOwnerPassword);
  await expect(
    otherPage.getByRole("button", { name: "Notifications, 2 unseen" }),
  ).toBeVisible();
  await page.goto(base + "/approvals");
  const secondCard = page
    .locator(".reading-approval-card")
    .filter({ hasText: "Second station" });
  await expect(secondCard.locator("form")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await secondCard
    .getByLabel("Approval note")
    .fill("Reviewed second station collections");
  await expect(secondCard.getByLabel("Approval note")).toHaveValue(
    "Reviewed second station collections",
  );
  await secondCard
    .getByRole("button", { name: "Approve variance", exact: true })
    .click();
  await expect(page.locator(".reading-approval-card")).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Select pump" })).toHaveValue(
    "main",
  );
  assert.equal(
    readState("demo").readings.find((r) => r.outlet === station)!.approval
      ?.status,
    "approved",
  );
  await page.getByRole("link", { name: "Approved 1", exact: true }).click();
  await expect(page.locator(".reading-approval-card")).toContainText(
    "Reviewed second station collections",
  );
  await expect(
    page.getByRole("button", { name: "Approve variance", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("combobox", { name: "Select pump" }).selectOption("all");
  await page.locator(".outlet-switch button").click();
  await expect(
    page.getByRole("heading", { name: "Approvals", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Pending 1", exact: true }).click();
  await expect(page.locator(".reading-approval-card form")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await page.getByLabel("Approval note").fill("Reviewed consolidated inbox");
  await page
    .getByRole("button", { name: "Approve variance", exact: true })
    .click();
  await expect(
    page.getByText("No pending reading approvals", { exact: true }),
  ).toBeVisible();
  assert.ok(
    readState("demo").readings.every((r) => r.approval?.status === "approved"),
  );
  await otherPage.reload();
  await expect(
    otherPage.getByRole("button", { name: "Notifications, 2 unseen" }),
  ).toBeVisible();
  await otherPage.goto(base + "/notifications");
  await expect(
    otherPage.locator(".notification-inbox [data-notification-id]"),
  ).toHaveCount(2);
  await expect(otherPage.locator(".notification-inbox")).toContainText(
    "Approved",
  );
  await otherContext.close();
  const managerContext = await browser.newContext();
  const managerPage = await managerContext.newPage();
  await login(managerPage, "supervisor@demo.local", password("supervisor"));
  await expect(
    managerPage.getByRole("button", { name: /^Notifications, / }),
  ).toHaveCount(0);
  assert.equal(
    await managerPage.evaluate(
      async () => (await fetch("/api/notifications")).status,
    ),
    403,
  );
  await managerPage.goto(base + "/approvals");
  await managerPage.waitForURL(base + "/");
  await managerPage.goto(base + "/notifications");
  await managerPage.waitForURL(base + "/");
  await managerContext.close();
  // A new manager reading reaches the owner's open inbox without a reload.
  await page.goto(base + "/notifications");
  await expect(bell()).toHaveAccessibleName("Notifications, 0 unseen");
  execute(
    { ...owner, id: "supervisor", role: "supervisor" },
    "station-reading",
    {
      nozzle: "n1",
      baseline: meterReference(readState("demo"), "n1").key,
      closing: "124502",
      cash: "100",
      reference: "LIVE-MANAGER-VARIANCE",
    },
  );
  await expect(bell()).toHaveAccessibleName("Notifications, 1 unseen", {
    timeout: 25000,
  });
  await expect(
    page.locator(".notification-inbox [data-notification-id]"),
  ).toHaveCount(3, { timeout: 25000 });
  assert.deepEqual(errors, []);
  writeFileSync(
    `${artifacts}/validation.json`,
    JSON.stringify(
      {
        passed: true,
        production,
        layouts: [320, 390, 768, 1024, 1440],
        centralApprovals: true,
        crossStationApproval: true,
        ownerOnly: true,
        notificationSeenUnseen: true,
        perOwnerCounts: true,
        reloadPersistence: true,
        seenDoesNotApprove: true,
        liveUpdates: true,
        batchGroupingCoveredByDomainTests: true,
      },
      null,
      2,
    ),
  );
  console.log(
    "Owner inbox suite passed: central readings approvals, cross-station/all-pump approval, Pending/Approved sections, bell, independent seen/unseen counts, mark-all, reload persistence, owner-only routes/API and five responsive widths.",
  );
} catch (error) {
  await page
    .screenshot({ path: `${artifacts}/failure.png`, fullPage: true })
    .catch(() => {});
  console.error(logs.slice(-2500));
  throw error;
} finally {
  await browser.close();
  server.kill("SIGTERM");
  await new Promise((r) => {
    if (server.exitCode !== null) r(null);
    else server.once("exit", r);
  });
  db.close();
  rmSync(temp, { recursive: true, force: true });
}

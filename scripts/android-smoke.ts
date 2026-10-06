import { _android, expect, type Locator } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const temp = mkdtempSync(join(tmpdir(), "pump-android-"));
const env = {
  ...process.env,
  PUMP_LEDGER_DB: join(temp, "test.sqlite"),
  PUMP_BUILD_DIR: ".next-android-test",
  NEXT_TELEMETRY_DISABLED: "1",
};
const seeded = execFileSync(
  process.execPath,
  ["node_modules/tsx/dist/cli.mjs", "scripts/demo.ts"],
  { env, encoding: "utf8" },
);
const password = (role: string) =>
  seeded.match(new RegExp(`${role}: ${role}@demo.local  password: (\\S+)`))![1];
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3102",
  ],
  { env, stdio: ["ignore", "pipe", "pipe"] },
);
let logs = "";
server.stdout?.on("data", (b) => (logs += String(b)));
server.stderr?.on("data", (b) => (logs += String(b)));
const serial = process.env.PUMP_ANDROID_SERIAL ?? "emulator-5560";
const devices = await _android.devices();
const device = devices.find((d) => d.serial() === serial);
for (const other of devices.filter((d) => d !== device)) await other.close();
if (!device) {
  server.kill("SIGTERM");
  rmSync(temp, { recursive: true, force: true });
  throw new Error(
    `Start the isolated emulator ${serial} before running this suite.`,
  );
}
let page:
  | Awaited<ReturnType<Awaited<ReturnType<typeof device.webView>>["page"]>>
  | undefined;
const base = "http://10.0.2.2:3102";
try {
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error(logs);
    try {
      if ((await fetch("http://127.0.0.1:3102/login")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  await device.installApk(readFileSync("artifacts/pumpledger-local.apk"));
  await device.shell("am force-stop com.pumpledger.app.local");
  await device.shell(
    "am start -n com.pumpledger.app.local/com.pumpledger.app.MainActivity --es local_test_server http://10.0.2.2:3102",
  );
  const view = await device.webView({ pkg: "com.pumpledger.app.local" });
  page = await view.page();
  const p = page;
  p.setDefaultTimeout(30000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const form = (action: string) =>
    p
      .locator('form[data-ready="true"]')
      .filter({ has: p.locator(`input[name="action"][value="${action}"]`) });
  const save = async (button: Locator) => {
    await Promise.all([
      p.waitForResponse((r) => r.request().method() === "POST"),
      button.click(),
    ]);
    await p.waitForLoadState("networkidle");
  };
  const login = async (role: string) => {
    await p.goto(base + "/login");
    await p.getByLabel("Email", { exact: true }).fill(`${role}@demo.local`);
    await p.getByLabel("Password", { exact: true }).fill(password(role));
    await save(p.getByRole("button", { name: "Sign in", exact: true }));
  };
  const logout = async () => {
    await p.waitForLoadState("networkidle");
    await p.getByRole("button", { name: "More sections" }).click();
    await expect(p.getByRole("dialog")).toBeVisible();
    await save(p.getByRole("button", { name: "Sign out", exact: true }));
  };
  await login("owner");
  await expect(
    p.getByRole("heading", { name: "Station overview" }),
  ).toBeVisible();
  assert.equal(await p.evaluate(() => location.hostname), "10.0.2.2");
  await p.goto(base + "/setup");
  await expect(form("configure")).toHaveAttribute("data-ready", "true");
  await form("configure")
    .getByLabel("Selected pump name")
    .fill("Android Station 1");
  await form("configure")
    .getByLabel("Address", { exact: true })
    .fill("Local Road");
  await form("configure").getByLabel("City", { exact: true }).fill("Pune");
  await form("configure")
    .getByLabel("State", { exact: true })
    .fill("Maharashtra");
  await form("configure").getByLabel("Pincode", { exact: true }).fill("411045");
  await save(
    form("configure").getByRole("button", { name: "Save pump details" }),
  );
  await form("add-outlet")
    .getByLabel("New pump name")
    .fill("Android Station 2");
  await save(form("add-outlet").getByRole("button", { name: "Add pump" }));
  await p.reload();
  await expect(p.getByRole("heading", { name: "My pumps (2)" })).toBeVisible();
  await expect(
    p.getByRole("heading", { name: "Android Station 1", exact: true }),
  ).toBeVisible();
  await expect(
    p.getByRole("heading", { name: "Android Station 2", exact: true }),
  ).toBeVisible();
  await p.goto(base + "/shifts");
  await form("employee-shift-create")
    .getByLabel("Shift name")
    .fill("Android employee shift");
  await form("employee-shift-create")
    .locator('input[name="employees"][value="operator"]')
    .check();
  await save(
    form("employee-shift-create").getByRole("button", {
      name: "Assign shift",
      exact: true,
    }),
  );
  await p
    .getByRole("link")
    .filter({
      has: p.getByRole("heading", {
        name: "Android employee shift",
        exact: true,
      }),
    })
    .click();
  await p.waitForLoadState("networkidle");
  await expect(
    p.getByRole("heading", { name: "Assigned employees", exact: true }),
  ).toBeVisible();
  const employeePath = new URL(p.url()).pathname;
  await logout();
  await login("operator");
  await p.goto(base + "/shifts");
  await expect(
    p.getByRole("heading", { name: "My employee shifts" }),
  ).toBeVisible();
  await expect(
    p.getByRole("heading", { name: "Android employee shift", exact: true }),
  ).toBeVisible();
  await p.goto(base + "/readings");
  assert.ok(!p.url().endsWith("/readings"));
  await logout();
  await login("supervisor");
  await p.goto(base + employeePath);
  await form("employee-shift-complete")
    .getByLabel("Completion note")
    .fill("Finished attendance");
  await save(
    form("employee-shift-complete").getByRole("button", {
      name: "Complete employee shift",
    }),
  );
  await p.goto(base + "/readings");
  const entry = form("station-reading");
  await p.getByRole("button", { name: "Add reading", exact: true }).click();
  await entry.locator("[data-nozzle-choice]").first().click();
  await entry.getByLabel("Closing totalizer (L)").fill("124510");
  await expect(p.getByTestId("calculated-sale")).toHaveText("₹1,042.10");
  await entry.getByRole("button", { name: "Continue to payments" }).click();
  await entry.getByLabel("Cash (₹)").fill("500");
  await entry.getByLabel("UPI (₹)").fill("542.10");
  await entry.getByRole("button", { name: "Review reading" }).click();
  await entry.getByLabel("Reference").fill("ANDROID-READING-1");
  await p.evaluate(() => {
    const raw = atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    );
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([bytes], "qa-reading.png", { type: "image/png" }),
    );
    const input = document.querySelector<HTMLInputElement>(
      "input[name=attachment]",
    );
    if (!input) throw new Error("Missing photo input");
    input.files = transfer.files;
  });
  await save(
    entry.getByRole("button", {
      name: "Save reading",
      exact: true,
    }),
  );
  await p
    .locator("[data-reading-id]")
    .filter({ hasText: "ANDROID-READING-1" })
    .getByRole("link", { name: "View" })
    .click();
  await p.waitForLoadState("networkidle");
  await expect(
    p.getByRole("heading", { name: "ANDROID-READING-1", exact: true }),
  ).toBeVisible();
  const readingPath = new URL(p.url()).pathname;
  const report = await p.evaluate(async (path) => {
    const r = await fetch(
      `/api/export?format=reading&reading=${path.split("/").pop()}`,
    );
    return { status: r.status, body: await r.json() };
  }, readingPath);
  assert.equal(report.status, 200);
  assert.equal(report.body.reading.sale, 104210);
  assert.equal(report.body.reading.photos.length, 1);
  const imageStatus = await p.evaluate(
    async (id) => (await fetch(`/api/media?id=${id}`)).status,
    report.body.reading.photos[0],
  );
  assert.equal(imageStatus, 200);
  await p.goto(base + "/readings");
  await p.getByRole("button", { name: "Add reading", exact: true }).click();
  await entry.locator("[data-nozzle-choice]").first().click();
  await entry.getByLabel("Closing totalizer (L)").fill("124520");
  await entry.getByRole("button", { name: "Continue to payments" }).click();
  await entry.getByLabel("Cash (₹)").fill("1042.10");
  await entry.getByRole("button", { name: "Review reading" }).click();
  await entry.getByLabel("Reference").fill("ANDROID-READING-2");
  await save(
    entry.getByRole("button", {
      name: "Save reading",
      exact: true,
    }),
  );
  const repeated = p
    .locator("[data-reading-id]")
    .filter({ hasText: "ANDROID-READING-2" });
  await expect(repeated).toHaveCount(1);
  await repeated.locator(".activity-details summary").click();
  await expect(repeated.getByText("1,24,510 L", { exact: true })).toBeVisible();
  await expect(repeated.getByText("1,24,520 L", { exact: true })).toBeVisible();
  await p.goto(base + "/readings");
  await p.getByRole("button", { name: "Add reading", exact: true }).click();
  await p
    .getByRole("button", { name: "Multiple nozzles", exact: true })
    .click();
  const batch = form("station-readings");
  await batch.getByRole("button", { name: "Select all", exact: true }).click();
  await expect(
    batch.getByLabel("Observed at", { exact: true }),
  ).toHaveAttribute("step", "60");
  const batchRows = batch.locator(".batch-reading-row");
  await expect(batchRows).toHaveCount(2);
  await expect(
    batch.locator(".batch-nozzle-choices .nozzle-art svg"),
  ).toHaveCount(2);
  await batchRows
    .nth(0)
    .getByLabel("Island 01 · Petrol · Closing totalizer (L)", { exact: true })
    .fill("124530");
  await batchRows
    .nth(1)
    .getByLabel("Island 01 · Diesel · Closing totalizer (L)", { exact: true })
    .fill("218010");
  const batchReferences = await batch
    .getByLabel(/ · Reference$/)
    .evaluateAll((inputs) =>
      inputs.map((input) => (input as HTMLInputElement).value),
    );
  assert.ok(
    await p
      .locator(".capture-dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await p.locator(".capture-dialog").evaluate((el) => (el.scrollTop = 0));
  await device.screenshot({ path: "artifacts/android-batch-readings.png" });
  await batch
    .getByRole("button", { name: "Continue to payments", exact: true })
    .click();
  await batch.getByLabel("Cash (₹)", { exact: true }).fill("500");
  await batch.getByLabel("UPI (₹)", { exact: true }).fill("963.60");
  await batch.getByLabel("Card (₹)", { exact: true }).fill("500");
  await expect(batch.getByTestId("entered-payment-total")).toHaveText(
    "₹1,963.60",
  );
  await device.screenshot({ path: "artifacts/android-batch-payments.png" });
  await batch
    .getByRole("button", { name: "Review readings", exact: true })
    .click();
  await device.screenshot({ path: "artifacts/android-batch-confirm.png" });
  await save(batch.getByRole("button", { name: "Save readings", exact: true }));
  await expect(p.locator(".capture-dialog")).not.toBeVisible();
  const batchResults = [];
  for (const reference of batchReferences) {
    const row = p.locator("[data-reading-id]").filter({ hasText: reference });
    await expect(row).toHaveCount(1);
    const id = await row.getAttribute("data-reading-id");
    batchResults.push(
      await p.evaluate(
        async (id) =>
          (await fetch(`/api/export?format=reading&reading=${id}`)).json(),
        id,
      ),
    );
  }
  assert.equal(batchResults.length, 2);
  assert.equal(batchResults[0].reading.at, batchResults[1].reading.at);
  for (const [channel, expected] of [
    ["cash", 50000],
    ["upi", 96360],
    ["card", 50000],
  ] as const)
    assert.equal(
      batchResults.reduce((sum, result) => sum + result.reading[channel], 0),
      expected,
    );
  assert.equal(
    batchResults.reduce((sum, result) => sum + result.reading.sale, 0),
    196360,
  );
  await p.goto(base + "/readings");
  await p.getByRole("button", { name: "Add reading", exact: true }).click();
  await entry.locator('[data-nozzle-choice="n1"]').click();
  await entry.getByLabel("Closing totalizer (L)").fill("124531");
  await entry.getByRole("button", { name: "Continue to payments" }).click();
  await expect(entry.locator(".payment-methods")).toHaveCount(0);
  await entry.getByLabel("Cash (₹)").fill("100");
  await expect(entry.locator(".reading-mismatch-notice:visible")).toContainText(
    "Shortage ₹4.21",
  );
  await entry.getByRole("button", { name: "Review reading" }).click();
  await entry.getByLabel("Reference").fill("ANDROID-VARIANCE");
  await save(entry.getByRole("button", { name: "Save reading", exact: true }));
  await expect(p.locator(".capture-dialog")).not.toBeVisible();
  await expect(p.getByRole("button", { name: "Approve variance" })).toHaveCount(
    0,
  );
  await logout();
  await login("owner");
  await p.goto(base + "/readings");
  await expect(
    p.getByRole("heading", { name: "Pending approvals (1)" }),
  ).toBeVisible();
  await p.getByRole("link", { name: "Open approvals" }).click();
  await expect(
    p.getByRole("heading", { name: "Approvals", exact: true }),
  ).toBeVisible();
  const bell = p.getByRole("button", { name: /^Notifications, / });
  await expect(bell).toHaveAccessibleName("Notifications, 1 unseen");
  await bell.click();
  const notifications = p.locator(".notification-popover");
  await expect(notifications).toContainText("Pending approval");
  await notifications
    .getByRole("button", { name: "Mark seen", exact: true })
    .click();
  await expect(bell).toHaveAccessibleName("Notifications, 0 unseen");
  await notifications
    .getByRole("button", { name: "Mark unseen", exact: true })
    .click();
  await expect(bell).toHaveAccessibleName("Notifications, 1 unseen");
  await device.screenshot({ path: "artifacts/android-notifications.png" });
  await notifications
    .getByRole("button", { name: "Close notifications" })
    .click();
  await expect(p.locator(".reading-approval-card form")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await device.screenshot({ path: "artifacts/android-owner-approval.png" });
  await p.getByLabel("Approval note").fill("Register checked on mobile");
  await save(p.getByRole("button", { name: "Approve variance", exact: true }));
  await expect(
    p.getByText("No pending reading approvals", { exact: true }),
  ).toBeVisible();
  await expect(bell).toHaveAccessibleName("Notifications, 0 unseen");
  await p.goto(base + "/readings");
  const varianceCard = p
    .locator("[data-reading-id]")
    .filter({ hasText: "ANDROID-VARIANCE" });
  await expect(varianceCard).toContainText("Variance approved");
  await p.goto(base + "/accounting");
  const jobs = await p.evaluate(async () =>
    (await fetch("/api/export?format=accounting")).text(),
  );
  assert.ok(jobs.includes("reading:" + report.body.reading.id));
  await p.goto(base + "/reports");
  await expect(
    p.getByRole("link", { name: "ANDROID-READING-1", exact: true }),
  ).toBeVisible();
  await p.goto(base + "/");
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  // Native screenshots must wait for CSS entrances and WebView composition.
  await expect(p.locator(".top-status")).toContainText("Server available");
  await p.locator(".content").evaluate(async (el) => {
    await Promise.all(
      el
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished.catch(() => {})),
    );
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  assert.equal(
    await p.evaluate(() => {
      const photo = document
        .querySelector(".overview-hero .station-photo")!
        .getBoundingClientRect();
      return [
        ...document.querySelectorAll(
          ".overview-hero h1, .overview-hero p, .overview-hero .primary",
        ),
      ].some((el) => {
        const rect = el.getBoundingClientRect();
        return (
          photo.left < rect.right &&
          photo.right > rect.left &&
          photo.top < rect.bottom &&
          photo.bottom > rect.top
        );
      });
    }),
    false,
    "Android station photo never covers text or the reading action",
  );
  await device.screenshot({ path: "artifacts/android-overview.png" });
  assert.deepEqual(errors, []);
  console.log(
    "Android emulator suite passed: native APK login, station edit/add persistence, independent employee assignment/completion, operator restrictions, single and multi-nozzle reading/payment posting, minute-only time input, photo transport/access, repeated meter intervals, supervisor shortage submission, owner approval, sales/accounting reports and mobile layout.",
  );
} catch (error) {
  if (device)
    await device
      .screenshot({ path: "artifacts/android-failure.png" })
      .catch(() => {});
  console.error(logs.slice(-1800));
  throw error;
} finally {
  await device.shell("am force-stop com.pumpledger.app.local").catch(() => {});
  await device.close();
  server.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 1000));
  rmSync(temp, { recursive: true, force: true });
}

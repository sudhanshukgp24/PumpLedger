import { chromium, expect, type Locator } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const temp = mkdtempSync(join(tmpdir(), "pump-browser-"));
const env = {
  ...process.env,
  PUMP_LEDGER_DB: join(temp, "test.sqlite"),
  NEXT_TELEMETRY_DISABLED: "1",
  PUMP_BUILD_DIR: ".next-smoke",
};
const seeded = execFileSync(
  process.execPath,
  ["node_modules/tsx/dist/cli.mjs", "scripts/demo.ts"],
  { env, encoding: "utf8" },
);
const credentials = (role: string) =>
  seeded.match(new RegExp(`${role}: ${role}@demo.local  password: (\\S+)`))![1];
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3101",
  ],
  { env, stdio: ["ignore", "pipe", "pipe"] },
);
let serverLog = "";
server.stdout?.on("data", (b) => (serverLog += String(b)));
server.stderr?.on("data", (b) => (serverLog += String(b)));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
page.setDefaultTimeout(30000);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const base = "http://127.0.0.1:3101";
const form = (action: string) =>
  page
    .locator('form[data-ready="true"]')
    .filter({ has: page.locator(`input[name="action"][value="${action}"]`) });
const save = async (button: Locator) => {
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    button.click(),
  ]);
  await page.waitForLoadState("networkidle");
  await expect(button)
    .toBeEnabled({ timeout: 1000 })
    .catch(() => {});
};
const goto = async (path: string) => {
  await page.goto(base + path);
  await page.waitForLoadState("networkidle");
};
const login = async (
  role: string,
  email = `${role}@demo.local`,
  password = credentials(role),
) => {
  await goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await save(page.getByRole("button", { name: "Sign in", exact: true }));
};
const logout = async () => {
  await save(page.getByRole("button", { name: "Sign out of workspace" }));
};
try {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error(serverLog);
    try {
      if ((await fetch(base + "/login")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  await goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Fuel station operations",
    }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/welcome-desktop.png",
    fullPage: true,
  });
  await login("owner");
  await expect(
    page.getByRole("heading", { name: "Station overview" }),
  ).toBeVisible();
  await goto("/setup");
  const edit = form("configure");
  await edit.getByLabel("Selected pump name").fill("Pump 1");
  await edit.getByLabel("Address", { exact: true }).fill("Road 1");
  await edit.getByLabel("City", { exact: true }).fill("Pune");
  await edit.getByLabel("State", { exact: true }).fill("Maharashtra");
  await edit.getByLabel("Pincode", { exact: true }).fill("411045");
  await save(edit.getByRole("button", { name: "Save pump details" }));
  const add = form("add-outlet");
  await add.getByLabel("New pump name").fill("Pump 2");
  await add.getByLabel("Address", { exact: true }).fill("Road 2");
  await add.getByLabel("City", { exact: true }).fill("Mumbai");
  await add.getByLabel("State", { exact: true }).fill("Maharashtra");
  await add.getByLabel("Pincode", { exact: true }).fill("123");
  await save(add.getByRole("button", { name: "Add pump" }));
  await expect(page.locator(".form-error")).toContainText("6 digits");
  await expect(add.getByLabel("New pump name")).toHaveValue("Pump 2");
  await add.getByLabel("Pincode", { exact: true }).fill("400001");
  await save(add.getByRole("button", { name: "Add pump" }));
  await expect(
    page.getByRole("heading", { name: "My pumps (2)" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Pump 1", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Pump 2", exact: true }),
  ).toBeVisible();
  const pump2 = page.locator(".pump-card").filter({
    has: page.getByRole("heading", { name: "Pump 2", exact: true }),
  });
  await save(pump2.getByRole("button", { name: "Manage this pump" }));
  await goto("/setup");
  await expect(form("configure").getByLabel("Selected pump name")).toHaveValue(
    "Pump 2",
  );
  await expect(
    form("configure").getByLabel("City", { exact: true }),
  ).toHaveValue("Mumbai");
  await expect(
    page.getByText("0 nozzles · 0 tanks", { exact: true }),
  ).toBeVisible();
  await form("configure")
    .getByLabel("Selected pump name")
    .fill("Pump 2 updated");
  await save(
    form("configure").getByRole("button", { name: "Save pump details" }),
  );
  const updated = page.locator(".pump-card").filter({
    has: page.getByRole("heading", { name: "Pump 2 updated", exact: true }),
  });
  await updated.locator("summary").click();
  await updated
    .getByLabel("Station name to confirm archive")
    .fill("Pump 2 updated");
  await updated.getByLabel("Archive reason").fill("Temporary closure");
  await save(
    updated.getByRole("button", { name: "Archive station", exact: true }),
  );
  await expect(updated.getByText("Archived", { exact: true })).toBeVisible();
  await save(
    updated.getByRole("button", { name: "Restore station", exact: true }),
  );
  await expect(updated.getByText("Archived", { exact: true })).toHaveCount(0);
  await save(
    updated.getByRole("button", { name: "Edit station", exact: true }),
  );
  await expect(
    form("configure").getByLabel("City", { exact: true }),
  ).toHaveValue("Mumbai");
  await form("add-outlet")
    .getByLabel("New pump name")
    .fill("Disposable station");
  await save(form("add-outlet").getByRole("button", { name: "Add pump" }));
  const disposable = page.locator(".pump-card").filter({
    has: page.getByRole("heading", {
      name: "Disposable station",
      exact: true,
    }),
  });
  await disposable.locator("summary").click();
  await disposable
    .getByLabel("Station name to confirm deletion")
    .fill("Disposable station");
  await save(
    disposable.getByRole("button", {
      name: "Delete empty station",
      exact: true,
    }),
  );
  await expect(
    page.getByRole("heading", { name: "My pumps (2)" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Disposable station", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Select pump").selectOption("main");
  await save(page.getByRole("button", { name: "Switch", exact: true }));
  await goto("/setup");
  await expect(
    form("configure").getByLabel("City", { exact: true }),
  ).toHaveValue("Pune");
  // Preserve regression coverage for existing combined records without creating them through the new employee UI.
  const legacyId = execFileSync(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "-e",
      "import { users, readState } from './src/lib/store'; import { execute } from './src/lib/service'; const a=users('demo').find(u=>u.role==='owner')!; execute({...a,outlet:'main'},'start',{name:'Browser morning',operator:'operator'}); console.log(readState('demo').shifts.at(-1)!.id)",
    ],
    { env, encoding: "utf8" },
  ).trim();
  const shiftPath = `/readings/legacy/${legacyId}`;
  await goto(shiftPath);
  await logout();
  await login("operator");
  await goto("/setup");
  assert.ok(!page.url().includes("/setup"));
  await goto(shiftPath);
  for (const f of await form("opening").all()) {
    await f
      .getByLabel("Observed opening (L)")
      .fill(
        (await f.locator('input[name="nozzle"]').getAttribute("value")) === "n1"
          ? "124500"
          : "218000",
      );
    await save(f.getByRole("button", { name: "Confirm opening" }));
    break;
  }
  if (await form("opening").count()) {
    await form("opening")
      .first()
      .getByLabel("Observed opening (L)")
      .fill("218000");
    await save(
      form("opening").first().getByRole("button", { name: "Confirm opening" }),
    );
  }
  await form("reading")
    .nth(0)
    .getByLabel("Closing totalizer (L)")
    .fill("124510");
  await page.context().setOffline(true);
  await form("reading")
    .nth(0)
    .getByRole("button", { name: "Save reading" })
    .click();
  await expect(page.locator(".form-error")).toContainText(
    "Captured on this device",
  );
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem("pump-offline-events-v1") ?? "[]",
        ).filter((e: { status: string }) => e.status === "queued").length,
    ),
    1,
  );
  const queuedReading = await page.evaluate(
    () => JSON.parse(localStorage.getItem("pump-offline-events-v1") ?? "[]")[0],
  );
  await page.context().setOffline(false);
  await page.waitForFunction(() =>
    JSON.parse(localStorage.getItem("pump-offline-events-v1") ?? "[]").some(
      (e: { status: string }) => e.status === "accepted",
    ),
  );
  await page.waitForLoadState("networkidle");
  await expect(
    form("reading").nth(1).locator('input[name="revision"]'),
  ).toHaveValue("3");
  await form("reading")
    .nth(1)
    .getByLabel("Closing totalizer (L)")
    .fill("218010");
  let interrupted = false;
  await page.route("**/readings/legacy/**", async (route) => {
    if (route.request().method() === "POST" && !interrupted) {
      interrupted = true;
      await route.fetch();
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await form("reading")
    .nth(1)
    .getByRole("button", { name: "Save reading" })
    .click();
  await expect(page.locator(".form-error").last()).toContainText(
    "queued with its original transaction ID",
  );
  await page.unroute("**/readings/legacy/**");
  await page
    .getByRole("button", { name: "Retry pending submissions", exact: true })
    .click();
  await page.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("pump-offline-events-v1") ?? "[]").filter(
        (e: { status: string }) => e.status === "accepted",
      ).length === 2,
  );
  await page.waitForLoadState("networkidle");

  await expect(form("handover").locator('input[name="revision"]')).toHaveValue(
    "4",
  );
  await form("handover").getByLabel("Cash (₹)", { exact: true }).fill("1900");
  await form("handover").getByLabel("Digital receipts (₹)").fill("63.60");
  await save(
    form("handover").getByRole("button", { name: "Save declaration" }),
  );
  await expect(form("handover").locator(".form-error")).toHaveCount(0);
  await expect(page.locator(".summary-strip")).toContainText("₹1,963.60");
  await logout();
  await login("supervisor");
  await goto(shiftPath);
  await form("review").getByLabel("Counted cash (₹)").fill("1900");
  await form("review").getByLabel("Verified digital (₹)").fill("63.60");
  await form("review").getByLabel("Verified account fueling (₹)").fill("0");
  await save(form("review").getByRole("button", { name: "Verify handover" }));
  await save(form("close").getByRole("button", { name: "End shift" }));
  assert.equal(
    await page
      .getByRole("button", { name: "Sign off shift", exact: true })
      .count(),
    0,
  );
  await logout();
  await login("owner");
  await goto(shiftPath);
  await save(form("approve").getByRole("button", { name: "Sign off shift" }));
  await expect(
    page.getByRole("heading", { name: "Signed off by Aarav Deshmukh" }),
  ).toBeVisible();
  const approved = await page.request.get(
    base + `/api/export?format=report&shift=${shiftPath.split("/").pop()}`,
  );
  assert.equal(approved.status(), 200);
  assert.equal((await approved.json()).shift.name, "Browser morning");
  await logout();
  await login("operator");
  await page.evaluate((event) => {
    event.id = crypto.randomUUID();
    event.values.request = event.id;
    event.status = "queued";
    delete event.acceptedAt;
    localStorage.setItem("pump-offline-events-v1", JSON.stringify([event]));
  }, queuedReading);
  await goto("/settings");
  await page.waitForFunction(() =>
    JSON.parse(localStorage.getItem("pump-offline-events-v1") ?? "[]").some(
      (e: { status: string; error?: string }) =>
        e.status === "failed" && e.error?.includes("locked"),
    ),
  );
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("pump-offline-events-v1") ?? "[]")[0]
          .values.closing,
    ),
    "124510",
  );
  await logout();
  await login("owner");
  await goto("/customers");
  await form("customer")
    .getByLabel("Customer / business name")
    .fill("Browser Fleet");
  await form("customer").getByLabel("Postpaid credit limit (₹)").fill("10000");
  await save(form("customer").getByRole("button", { name: "Create account" }));
  await expect(
    page.getByRole("heading", { name: "Browser Fleet", exact: true }),
  ).toBeVisible();
  await form("customer-payment").getByLabel("Payment received (₹)").fill("100");
  await form("customer-payment").getByLabel("Payment reference").fill("PAY1");
  await save(
    form("customer-payment").getByRole("button", { name: "Record receipt" }),
  );
  await goto("/fleet");
  await page.getByText("+ Add vehicle", { exact: true }).click();
  await form("vehicle").getByLabel("Vehicle registration").fill("MH12TEST1234");
  await save(form("vehicle").getByRole("button", { name: "Add vehicle" }));
  await page.getByText("+ Add driver", { exact: true }).click();
  await form("driver").getByLabel("Driver name").fill("Browser Driver");
  await save(form("driver").getByRole("button", { name: "Add driver" }));
  await page
    .getByText("Issue fleet QR", { exact: true })
    .filter({ hasNot: page.locator("button") })
    .first()
    .click();
  await save(
    form("credential").getByRole("button", { name: "Issue fleet QR" }),
  );
  await expect(page.getByAltText("Fleet identity QR")).toBeVisible();
  await goto("/loyalty");
  const config = form("loyalty-config");
  await config.locator("select[name=enabled]").selectOption("yes");
  await save(config.getByRole("button", { name: "Save loyalty program" }));
  await form("member").getByLabel("Member name").fill("Browser Member");
  await form("member").getByLabel("Member phone").fill("9999999999");
  await save(form("member").getByRole("button", { name: "Enroll member" }));
  await expect(page.getByAltText("Loyalty identity QR")).toBeVisible();
  await goto("/finance");
  await form("expense").getByLabel("Expense description").fill("Electricity");
  await form("expense").getByLabel("Expense amount (₹)").fill("100");
  await save(form("expense").getByRole("button", { name: "Save expense" }));
  await form("settlement").getByLabel("Settlement reference").fill("BANK1");
  await form("settlement").getByLabel("Gross receipts (₹)").fill("63.60");
  await form("settlement").getByLabel("Provider fees (₹)").fill("0.60");
  await form("settlement").getByLabel("Net bank credit (₹)").fill("63");
  await save(
    form("settlement").getByRole("button", { name: "Record settlement" }),
  );
  const receiptId = await page.locator("code").first().innerText();
  await form("match-settlement").getByRole("checkbox").first().check();
  await expect(
    form("match-settlement").getByLabel("Receipt IDs (comma-separated)"),
  ).toHaveValue(receiptId);
  await expect(
    form("match-settlement").locator(".settlement-picker p"),
  ).toContainText("Difference ₹0.00");
  await save(
    form("match-settlement").getByRole("button", { name: "Match receipts" }),
  );
  await expect(
    page.getByRole("heading", { name: "BANK1 · matched" }),
  ).toBeVisible();
  await goto("/deliveries");
  await form("bowser")
    .getByLabel("Bowser / tanker name")
    .fill("Browser Bowser");
  await form("bowser").getByLabel("Bowser capacity (L)").fill("1000");
  await save(form("bowser").getByRole("button", { name: "Add bowser" }));
  await form("transfer").getByLabel("Transfer quantity (L)").fill("100");
  await save(
    form("transfer").getByRole("button", { name: "Record internal transfer" }),
  );
  await form("order").getByLabel("Delivery quantity (L)").fill("10");
  await form("order").getByLabel("Delivery price (₹/L)").fill("100");
  await form("order").getByLabel("Delivery address").fill("Factory");
  await form("order").getByLabel("Assigned driver").fill("Delivery Driver");
  await save(form("order").getByRole("button", { name: "Schedule delivery" }));
  await form("deliver-order")
    .getByLabel("Customer delivery acknowledgement")
    .fill("Customer signed for 10 L");
  await save(
    form("deliver-order").getByRole("button", {
      name: "Confirm delivered & invoice",
    }),
  );
  await expect(page.getByText(/Customer acknowledgement:/)).toBeVisible();
  await goto("/stock");
  const delivery = form("delivery").first();
  await delivery.getByLabel("Received quantity (L)").fill("100");
  await delivery.getByLabel("Invoice / delivery reference").fill("RECV1");
  await save(delivery.getByRole("button", { name: "Record delivery" }));
  const measurement = form("measurement").first();
  await measurement
    .getByLabel("Measured volume (L, if direct volume selected)")
    .fill("14500");
  await save(measurement.getByRole("button", { name: "Save measurement" }));
  await goto("/shifts");
  await expect(
    page.getByRole("heading", { name: "Employee shifts", level: 1 }),
  ).toBeVisible();
  const staffing = form("employee-shift-create");
  await staffing.getByLabel("Shift name").fill("Employee morning");
  await staffing.locator('input[name="employees"][value="operator"]').check();
  await staffing.locator('input[name="employees"][value="supervisor"]').check();
  await save(
    staffing.getByRole("button", { name: "Assign shift", exact: true }),
  );
  await page
    .getByRole("link")
    .filter({
      has: page.getByRole("heading", { name: "Employee morning", exact: true }),
    })
    .click();
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("heading", { name: "Assigned employees" }),
  ).toBeVisible();
  await form("employee-shift-complete")
    .getByLabel("Completion note")
    .fill("Team finished");
  await save(
    form("employee-shift-complete").getByRole("button", {
      name: "Complete employee shift",
    }),
  );
  await goto("/readings");
  const independent = form("station-reading");
  await page.getByRole("button", { name: "Add reading", exact: true }).click();
  await independent.locator('[data-nozzle-choice="n1"]').click();
  await independent.getByLabel("Closing totalizer (L)").fill("124520");
  await expect(page.getByTestId("calculated-sale")).toHaveText("₹1,042.10");
  await independent
    .getByRole("button", { name: "Continue to payments" })
    .click();
  await expect(independent.getByLabel("Closing totalizer (L)")).toBeHidden();
  await independent.getByLabel("Cash (₹)").fill("400");
  await independent.getByLabel("UPI (₹)").fill("342.10");
  await independent.getByLabel("Customer credit (₹)").fill("200");
  await expect(independent.getByTestId("payment-balance")).toContainText(
    "Shortage₹100.00",
  );
  await independent
    .getByLabel("Credit customer", { exact: true })
    .selectOption({ label: "Browser Fleet" });
  await expect(
    independent.getByRole("button", { name: "Review reading" }),
  ).toBeEnabled();
  await independent.getByRole("button", { name: "Back to meter" }).click();
  await expect(independent.getByLabel("Closing totalizer (L)")).toHaveValue(
    "124520",
  );
  await independent
    .getByRole("button", { name: "Continue to payments" })
    .click();
  await expect(independent.getByLabel("Cash (₹)")).toHaveValue("400");
  await independent.getByLabel("Cash (₹)").fill("500.00");
  await expect(independent.getByLabel("Cash (₹)")).toHaveValue("500.00");
  await expect(independent.getByTestId("payment-balance")).toContainText(
    "Matched",
  );
  await independent.getByLabel("Cash (₹)").fill("500.01");
  await expect(independent.getByTestId("payment-balance")).toContainText(
    "Excess₹0.01",
  );
  await independent.getByLabel("Cash (₹)").fill("500");
  await independent.getByRole("button", { name: "Review reading" }).click();
  await independent.getByLabel("Reference").fill("READING-001");
  await save(
    independent.getByRole("button", {
      name: "Save reading",
      exact: true,
    }),
  );
  await page
    .locator("[data-reading-id]")
    .filter({ hasText: "READING-001" })
    .getByRole("link", { name: "View" })
    .click();
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("heading", { name: "READING-001", exact: true }),
  ).toBeVisible();
  const readingPath = new URL(page.url()).pathname;
  const record = await page.request.get(
    base + "/api/export?format=reading&reading=" + readingPath.split("/").pop(),
  );
  assert.equal(record.status(), 200);
  const posted = (await record.json()).reading;
  assert.equal(posted.sale, 104210);
  assert.equal(posted.cash + posted.digital + posted.credit, posted.sale);
  assert.equal(posted.opening, 124510);
  await form("station-reading-correct")
    .getByLabel("Closing totalizer (L)")
    .fill("124522");
  await form("station-reading-correct")
    .getByRole("button", { name: "Continue to payments" })
    .click();
  await form("station-reading-correct").getByLabel("Cash (₹)").fill("700");
  await form("station-reading-correct").getByLabel("UPI (₹)").fill("350.52");
  await form("station-reading-correct")
    .getByRole("button", { name: "Review reading" })
    .click();
  await form("station-reading-correct")
    .getByLabel("Correction reason")
    .fill("Photo verified");
  await save(
    form("station-reading-correct").getByRole("button", {
      name: "Save correction",
    }),
  );
  const corrected = (
    await (
      await page.request.get(
        base + "/api/export?format=reading&reading=" + posted.id,
      )
    ).json()
  ).reading;
  assert.equal(corrected.sale, 125052);
  assert.equal(corrected.history.length, 1);
  await goto("/reports");
  await expect(
    page.getByRole("link", { name: "READING-001", exact: true }),
  ).toBeVisible();
  const salesCSV = await (
    await page.request.get(base + "/api/export?format=sales")
  ).text();
  assert.ok(salesCSV.includes("READING-001") && salesCSV.includes("125052"));
  const jobsCSV = await (
    await page.request.get(base + "/api/export?format=accounting")
  ).text();
  assert.ok(
    jobsCSV.includes("reading:" + posted.id) && jobsCSV.includes("reversal"),
  );
  await goto("/readings");
  await page.getByRole("button", { name: "Add reading", exact: true }).click();
  await form("station-reading").locator('[data-nozzle-choice="n1"]').click();
  await form("station-reading")
    .getByLabel("Closing totalizer (L)")
    .fill("124532");
  await form("station-reading")
    .getByRole("button", { name: "Continue to payments" })
    .click();
  await form("station-reading").getByLabel("Cash (₹)").fill("1042.10");
  await form("station-reading")
    .getByRole("button", { name: "Review reading" })
    .click();
  await form("station-reading").getByLabel("Reference").fill("READING-002");
  let interruptedBundle = false;
  await page.route("**/readings*", async (route) => {
    if (route.request().method() === "POST" && !interruptedBundle) {
      interruptedBundle = true;
      const accepted = await route.fetch();
      assert.ok(accepted.ok());
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await form("station-reading")
    .getByRole("button", { name: "Save reading", exact: true })
    .click();
  await expect(page.locator(".form-error")).toContainText("Connection lost");
  await page.unroute("**/readings*");
  await save(
    form("station-reading").getByRole("button", {
      name: "Save reading",
      exact: true,
    }),
  );
  await expect(
    page.locator("[data-reading-id]").filter({ hasText: "READING-002" }),
  ).toHaveCount(1);
  const history = page.getByTestId("reading-history");
  await history.getByLabel("Search reading history").fill("READING-002");
  await expect(
    history.locator("[data-reading-id]").filter({ hasText: "READING-001" }),
  ).toHaveCount(0);
  await expect(
    history.locator("[data-reading-id]").filter({ hasText: "READING-002" }),
  ).toHaveCount(1);
  await history.getByLabel("Search reading history").fill("no-such-reading");
  await expect(
    history.getByText("No readings match your filters."),
  ).toBeVisible();
  await history.getByRole("button", { name: "Clear filters" }).click();
  await history.locator(".filter-drawer summary").click();
  await history.getByLabel("Sort reading history").selectOption("sales");
  await expect(history.locator("[data-reading-id]").first()).toContainText(
    "READING-001",
  );
  await history.getByLabel("Sort reading history").selectOption("oldest");
  await expect(history.locator("[data-reading-id]").first()).toContainText(
    "READING-001",
  );
  await history
    .getByLabel("Filter history by nozzle")
    .selectOption({ index: 1 });
  await expect(history.locator("[data-reading-id]")).toHaveCount(2);
  await goto(readingPath);
  await expect(
    page.getByText("A later reading depends on this record.", { exact: false }),
  ).toBeVisible();
  await goto("/readings");
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "Readings mobile overflow",
  );
  await page.screenshot({
    path: "artifacts/readings-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1050 });
  for (const path of ["/reports", "/analytics", "/accounting", "/settings"]) {
    await goto(path);
    await expect(page.locator("h1")).toBeVisible();
  }
  const exported = await page.request.get(base + "/api/export?format=tally");
  assert.equal(exported.status(), 200);
  assert.ok((await exported.text()).includes("<ENVELOPE>"));
  await goto("/setup");
  const staff = form("staff");
  await staff
    .getByLabel("Staff / customer user name")
    .fill("Fleet Portal User");
  await staff.getByLabel("Email", { exact: true }).fill("fleet@browser.test");
  await staff
    .getByLabel("Initial password (12+ characters)")
    .fill("Browser-password-123");
  await staff.locator("select[name=role]").selectOption("fleet");
  await staff
    .locator("select[name=customerId]")
    .selectOption({ label: "Browser Fleet · fleet" });
  await save(staff.getByRole("button", { name: "Create user" }));
  await logout();
  await login("fleet", "fleet@browser.test", "Browser-password-123");
  await expect(
    page.getByRole("heading", { name: "Browser Fleet", exact: true }),
  ).toBeVisible();
  assert.equal(
    (await page.request.get(base + "/api/export?format=sales")).status(),
    403,
  );
  await goto("/setup");
  assert.ok(page.url().includes("/portal"));
  await logout();
  await login("owner");
  await goto("/");
  const recordedSales = await page
    .locator(".summary-strip strong")
    .first()
    .innerText();
  await expect(page.getByTestId("period-selected-sale")).toHaveText(
    recordedSales,
  );
  await page.locator(".performance-bars button").first().click();
  await expect(page.getByTestId("period-selected-sale")).toHaveText("₹0.00");
  await page.locator(".performance-bars button").last().click();
  await expect(page.getByTestId("period-selected-sale")).toHaveText(
    recordedSales,
  );
  await page.screenshot({
    path: "artifacts/overview-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "artifacts/overview-mobile.png",
    fullPage: true,
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "Mobile has horizontal overflow",
  );
  // Navigation remains usable on small phones; keyboard and motion preferences work.
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Overview overflow at ${width}px`,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  const navigation = page.getByRole("navigation", {
    name: "Workspace",
    exact: true,
  });
  await expect(navigation).toBeVisible();
  await navigation.getByRole("link", { name: "Overview", exact: true }).focus();
  await page.keyboard.press("Escape");
  await expect(navigation).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Open navigation" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await navigation.getByRole("link", { name: "Readings", exact: true }).click();
  await expect(page).toHaveURL(/\/readings/);
  await expect(
    page.getByRole("navigation", { name: "Workspace", exact: true }),
  ).toBeHidden();
  await goto("/");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await page
      .locator(".content")
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  assert.equal(
    await page
      .locator(".scene-object")
      .evaluate((el) => getComputedStyle(el).transform),
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.deepEqual(errors, []);
  await page.setViewportSize({ width: 1440, height: 1050 });
  await logout();
  await goto("/welcome");
  await expect(
    page.getByRole("heading", {
      name: "Fuel station operations",
    }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/welcome-desktop.png",
    fullPage: true,
  });
  await goto("/register");
  await page.getByLabel("Your name", { exact: true }).fill("Launch Owner");
  await page.getByLabel("Email", { exact: true }).fill("launch@browser.test");
  await page.getByLabel("Organization name").fill("Launch Company");
  await page.getByLabel("First station name").fill("Launch Station");
  await page
    .getByLabel("Password", { exact: true })
    .fill("Launch-password-123");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("Different-password-123");
  await page.getByRole("checkbox").check();
  await save(page.getByRole("button", { name: "Create workspace" }));
  await expect(page.locator(".notice.error")).toContainText(
    "Passwords do not match",
  );
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
    "launch@browser.test",
  );
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("Launch-password-123");
  await save(page.getByRole("button", { name: "Create workspace" }));
  await expect(
    page.getByRole("heading", { name: "Launch checklist" }),
  ).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "Station setup progress" }),
  ).toHaveAttribute("aria-valuenow", "1");
  await expect(
    page.getByRole("progressbar", { name: "Station setup progress" }),
  ).toHaveAttribute("aria-valuemax", "7");
  assert.equal(
    (
      await page.request.get(
        base + `/api/export?format=report&shift=${shiftPath.split("/").pop()}`,
      )
    ).status(),
    404,
  );
  await goto("/setup");
  await expect(
    page.getByRole("heading", { name: "My pumps (1)" }),
  ).toBeVisible();
  await form("staff")
    .getByLabel("Staff / customer user name")
    .fill("Launch Operator");
  await form("staff")
    .getByLabel("Email", { exact: true })
    .fill("operator@launch.test");
  await form("staff")
    .getByLabel("Initial password (12+ characters)")
    .fill("Temporary-password-123");
  await save(form("staff").getByRole("button", { name: "Create user" }));
  await save(
    page.getByRole("button", { name: "Issue one-time password link" }),
  );
  const accessLink = await page.getByLabel("One-time access link").inputValue();
  await logout();
  await page.goto(accessLink);
  await page
    .getByLabel("New password", { exact: true })
    .fill("Reset-password-123");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("Reset-password-123");
  await save(page.getByRole("button", { name: "Save password", exact: true }));
  await login("operator", "operator@launch.test", "Reset-password-123");
  await expect(
    page.getByRole("heading", { name: "Station overview" }),
  ).toBeVisible();
  await logout();
  await page.goto(accessLink);
  await page
    .getByLabel("New password", { exact: true })
    .fill("Another-password-123");
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill("Another-password-123");
  await save(page.getByRole("button", { name: "Save password", exact: true }));
  await expect(page.locator(".notice.error")).toContainText(
    "invalid or expired",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Browser product suite passed: independent employee shifts, manager readings with split payments, validation rollback, correction history/accounting reversal, report integration, repeated meter intervals, station edit/archive/restore/delete, new-workspace onboarding, one-time password links, tenant isolation, two-pump persistence, error-value preservation, offline capture/reconnect/uncertain-response recovery/locked-shift rejection, owner/operator/supervisor/fleet roles, complete shift, customer receipt, fleet QR, loyalty enrollment, expenses, settlement matching, bowser delivery, stock, exports and responsive layout.",
  );
} catch (error) {
  await page
    .screenshot({ path: "artifacts/browser-failure.png", fullPage: true })
    .catch(() => {});
  console.error(serverLog.slice(-2000));
  throw error;
} finally {
  await browser.close();
  server.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 1000));
  rmSync(temp, { recursive: true, force: true });
}

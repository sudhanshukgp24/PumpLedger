import { chromium, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const temp = mkdtempSync(join(tmpdir(), "pump-batch-"));
process.env.PUMP_LEDGER_DB = join(temp, "test.sqlite");
const env = {
  ...process.env,
  PUMP_BUILD_DIR: ".next-batch-test",
  NEXT_TELEMETRY_DISABLED: "1",
};
const seeded = execFileSync(
  process.execPath,
  ["node_modules/tsx/dist/cli.mjs", "scripts/demo.ts"],
  { env, encoding: "utf8" },
);
const password = seeded.match(/owner: owner@demo.local  password: (\S+)/)![1];
const { db, readState } = await import("../src/lib/store");
const { execute } = await import("../src/lib/service");
const owner = {
  id: "owner",
  tenant: "demo",
  name: "Owner",
  role: "owner" as const,
  outlet: "main",
};
execute(owner, "product", { name: "CNG", unit: "kg", price: "80" });
execute(owner, "nozzle", {
  name: "CNG 1",
  product: readState("demo").products.at(-1)!.id,
  meter: "100",
});
execute(owner, "customer", {
  name: "Batch Fleet",
  model: "postpaid",
  limit: "10000",
});
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3104",
  ],
  { env, stdio: ["ignore", "pipe", "pipe"] },
);
let logs = "";
server.stdout?.on("data", (b) => (logs += String(b)));
server.stderr?.on("data", (b) => (logs += String(b)));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(30000);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const base = "http://127.0.0.1:3104";
const artifacts = "artifacts/batch-readings";
mkdirSync(artifacts, { recursive: true });
const form = () =>
  page.locator('form[data-ready="true"]').filter({
    has: page.locator('input[name="action"][value="station-readings"]'),
  });
try {
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error(logs);
    try {
      if ((await fetch(base + "/login")).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await page.goto(base + "/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@demo.local");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(base + "/");
  await page.goto(base + "/readings");
  await page.getByRole("button", { name: "Add reading", exact: true }).click();
  await page
    .getByRole("button", { name: "Multiple nozzles", exact: true })
    .click();
  await expect(
    form().getByRole("button", { name: "Continue to payments", exact: true }),
  ).toBeDisabled();
  await form().getByRole("button", { name: "Select all", exact: true }).click();
  await expect(form().locator(".batch-reading-row")).toHaveCount(3);
  await expect(
    form().locator(".batch-nozzle-choices .nozzle-art svg"),
  ).toHaveCount(3);
  const at = new Date(Date.now() - 120000 + 330 * 60000)
    .toISOString()
    .slice(0, 16);
  await expect(
    form().getByLabel("Observed at", { exact: true }),
  ).toHaveAttribute("step", "60");
  await form().getByLabel("Observed at", { exact: true }).fill(at);
  const names = ["Island 01 · Petrol", "Island 01 · Diesel", "CNG 1"];
  for (const [i, value] of ["124510", "218020", "110"].entries())
    await form()
      .getByLabel(`${names[i]} · Closing totalizer (${i === 2 ? "kg" : "L"})`, {
        exact: true,
      })
      .fill(value);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6ZQAAAABJRU5ErkJggg==",
    "base64",
  );
  await form()
    .getByLabel(`${names[0]} · Totalizer photo (optional)`, { exact: true })
    .setInputFiles({ name: "meter.png", mimeType: "image/png", buffer: png });
  for (const row of await form().locator(".batch-row-options > summary").all())
    await row.click();
  for (const [i, reference] of [
    "BATCH-SAME",
    "BATCH-SAME",
    "BATCH-CNG",
  ].entries())
    await form()
      .getByLabel(`${names[i]} · Reference`, { exact: true })
      .fill(reference);
  await form()
    .getByRole("button", { name: "Continue to payments", exact: true })
    .click();
  await expect(form().getByLabel("Cash (₹)", { exact: true })).toBeVisible();
  await form().getByLabel("Cash (₹)", { exact: true }).fill("400");
  await form().getByLabel("UPI (₹)", { exact: true }).fill("1542.10");
  await form().getByLabel("Card (₹)", { exact: true }).fill("1643");
  await form().getByLabel("Customer credit (₹)", { exact: true }).fill("100");
  await expect(form().getByTestId("entered-payment-total")).toHaveText(
    "₹3,685.10",
  );
  await form()
    .getByRole("button", { name: "Review readings", exact: true })
    .click();
  await expect(
    form().getByLabel("Credit customer", { exact: true }),
  ).toBeFocused();
  await form()
    .getByLabel("Credit customer", { exact: true })
    .selectOption({ label: "Batch Fleet" });
  await form().getByLabel("Cash (₹)", { exact: true }).fill("400.01");
  await expect(
    form().getByRole("button", { name: "Review readings", exact: true }),
  ).toBeEnabled();
  await expect(form().getByTestId("payment-balance")).toContainText("Excess");
  await form().getByLabel("Cash (₹)", { exact: true }).fill("400");
  await page
    .getByRole("button", { name: "Single nozzle", exact: true })
    .click();
  const single = page.locator("form").filter({
    has: page.locator('input[name="action"][value="station-reading"]'),
  });
  await expect(single.locator('input[name="at"]')).toHaveAttribute(
    "step",
    "60",
  );
  await page
    .getByRole("button", { name: "Multiple nozzles", exact: true })
    .click();
  await form().getByRole("button", { name: "Cancel", exact: true }).click();
  await page
    .getByRole("button", { name: "Resume reading", exact: true })
    .click();
  await expect(form().getByLabel("Cash (₹)", { exact: true })).toHaveValue(
    "400",
  );
  const layouts = [];
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await form()
      .locator(".capture-progress")
      .getByRole("button", { name: "Meter", exact: true })
      .click();
    for (const stage of ["meter", "payments", "confirm"]) {
      if (stage === "payments")
        await form()
          .getByRole("button", { name: "Continue to payments", exact: true })
          .click();
      if (stage === "confirm")
        await form()
          .getByRole("button", { name: "Review readings", exact: true })
          .click();
      const fill = await page
        .locator(".batch-reading-fields")
        .evaluate(
          (el) =>
            el.getBoundingClientRect().width /
            el.closest(".capture-dialog-body")!.clientWidth,
        );
      assert.ok(fill > 0.85, `Batch form fills the dialog at ${width}px`);
      const overflow = await page
        .locator(".capture-dialog")
        .evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      assert.equal(overflow, false, `${stage} dialog overflows at ${width}px`);
      await page
        .locator(".capture-dialog")
        .evaluate((el) => (el.scrollTop = 0));
      await page.screenshot({ path: `${artifacts}/${stage}-${width}.png` });
    }
    layouts.push(width);
  }
  // A rejected later row must retain the complete entry, with no partial save.
  await form()
    .getByRole("button", { name: "Save readings", exact: true })
    .click();
  await expect(form().getByRole("alert")).toContainText(
    "Island 01 · Diesel: Reading reference is already recorded",
  );
  assert.equal(readState("demo").readings.length, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM media").get()?.n, 0);
  await expect(form().getByLabel("Cash (₹)", { exact: true })).toHaveValue(
    "400",
  );
  await form()
    .getByRole("button", { name: "Back to payments", exact: false })
    .click();
  await form()
    .getByRole("button", { name: "Back to meter", exact: false })
    .click();
  await form()
    .getByLabel(`${names[1]} · Reference`, { exact: true })
    .fill("BATCH-DIESEL");
  await form()
    .getByRole("button", { name: "Continue to payments", exact: true })
    .click();
  await form()
    .getByRole("button", { name: "Review readings", exact: true })
    .click();
  const request = await form().locator('input[name="request"]').inputValue();
  let interrupted = false;
  await page.route("**/readings*", async (route) => {
    if (route.request().method() === "POST" && !interrupted) {
      interrupted = true;
      const response = await route.fetch();
      assert.ok(response.ok());
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await form()
    .getByRole("button", { name: "Save readings", exact: true })
    .click();
  await expect(form().getByRole("alert")).toContainText("Connection lost");
  assert.equal(readState("demo").readings.length, 3);
  await expect(form().locator('input[name="request"]')).toHaveValue(request);
  await page.unroute("**/readings*");
  await form()
    .getByRole("button", { name: "Save readings", exact: true })
    .click();
  await expect(page.locator(".capture-dialog")).not.toBeVisible();
  await expect(page.locator("[data-reading-id]")).toHaveCount(3);
  const s = readState("demo");
  assert.equal(s.readings.length, 3);
  assert.ok(
    s.readings.every((r) => r.at === new Date(at + "+05:30").toISOString()),
  );
  assert.equal(
    s.readings.reduce((sum, r) => sum + r.sale, 0),
    368510,
  );
  assert.equal(s.readings[0].photos.length, 1);
  const exported = await (
    await page.request.get(base + "/api/export?format=reading-sales")
  ).text();
  assert.ok(exported.includes("UPI paise") && exported.includes("Card paise"));
  const firstRecord = page
    .locator("[data-reading-id]")
    .filter({ hasText: "BATCH-SAME" });
  await firstRecord.locator(".activity-details summary").click();
  await expect(firstRecord.getByText("UPI", { exact: true })).toBeVisible();
  await expect(firstRecord.getByText("Card", { exact: true })).toBeVisible();
  for (const [channel, amount] of [
    ["cash", 40000],
    ["upi", 154210],
    ["card", 164300],
    ["credit", 10000],
  ] as const)
    assert.equal(
      s.readings.reduce((sum, reading) => sum + (reading[channel] ?? 0), 0),
      amount,
    );
  assert.ok(
    s.readings.every(
      (reading) =>
        reading.digital === reading.upi! + reading.card! &&
        reading.paymentAllocation === "proportional",
    ),
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM requests WHERE id=?").get(request)?.n,
    1,
  );
  // Managers can submit actual collections even when they differ from meter sales.
  const managerPassword = seeded.match(
    /supervisor: supervisor@demo.local  password: (\S+)/,
  )![1];
  const loginAs = async (email: string, secret: string) => {
    await page.getByRole("button", { name: "Sign out of workspace" }).click();
    await page.waitForURL(base + "/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(secret);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL(base + "/");
  };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await loginAs("supervisor@demo.local", managerPassword);
  await page.goto(base + "/readings");
  await page.getByRole("button", { name: "Add reading", exact: true }).click();
  await page
    .getByRole("button", { name: "Multiple nozzles", exact: true })
    .click();
  await form().getByRole("button", { name: "Select all", exact: true }).click();
  for (const [index, closing] of ["124511", "218021", "111"].entries())
    await form()
      .getByLabel(
        `${names[index]} · Closing totalizer (${index === 2 ? "kg" : "L"})`,
        { exact: true },
      )
      .fill(closing);
  await form().getByRole("button", { name: "Continue to payments" }).click();
  await expect(form().locator(".payment-methods")).toHaveCount(0);
  await form().getByLabel("Cash (₹)").fill("200");
  await form().getByLabel("UPI (₹)").fill("50");
  await form().getByLabel("Card (₹)").fill("10");
  await expect(form().getByTestId("entered-payment-total")).toHaveText(
    "₹260.00",
  );
  await expect(
    form().locator(".reading-mismatch-notice:visible"),
  ).toContainText("Shortage ₹16.36");
  await expect(
    form().getByRole("button", { name: "Review readings" }),
  ).toBeEnabled();
  await page.screenshot({ path: `${artifacts}/mismatch-payments-desktop.png` });
  await form().getByRole("button", { name: "Review readings" }).click();
  await expect(
    form().locator(".reading-mismatch-notice:visible"),
  ).toContainText("Owner approval required.");
  await form()
    .getByRole("button", { name: "Save readings", exact: true })
    .click();
  await expect(page.locator(".capture-dialog")).not.toBeVisible();
  const pendingBatch = readState("demo").readings.slice(3);
  assert.equal(pendingBatch.length, 3);
  assert.ok(pendingBatch.every((r) => r.approval?.status === "pending"));
  assert.equal(
    readState("demo").alerts.filter((a) => !a.read && a.ownerOnly).length,
    1,
  );
  await expect(
    page.getByRole("button", { name: "Approve variance" }),
  ).toHaveCount(0);
  await page.goto(base + "/");
  await expect(page.getByRole("link", { name: "Review mismatch" })).toHaveCount(
    0,
  );
  await loginAs("owner@demo.local", password);
  await expect(
    page.getByRole("link", { name: "Review mismatch" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Review mismatch" }).click();
  await expect(
    page.getByRole("heading", { name: "Owner approval", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".reading-approval-card")).toContainText(
    "Shortage₹16.36",
  );
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Approval overflow at ${width}px`,
    );
    await page.screenshot({
      path: `${artifacts}/owner-approval-${width}.png`,
      fullPage: true,
    });
  }
  const approvalForm = page.locator("form[data-ready=true]").filter({
    has: page.locator("input[name=action][value=station-reading-approve]"),
  });
  await approvalForm.getByRole("button", { name: "Approve variance" }).click();
  await expect(approvalForm.getByLabel("Approval note")).toBeFocused();
  await approvalForm
    .getByLabel("Approval note")
    .fill("Cash collections verified against register");
  const { eligible } = await import("../src/lib/accounting");
  const beforeApproval = readState("demo");
  assert.ok(
    beforeApproval.accounting
      .filter((j) =>
        pendingBatch.some((r) => j.source.startsWith(`reading:${r.id}:`)),
      )
      .every((j) => !eligible(beforeApproval, j)),
  );
  let approvalInterrupted = false;
  await page.route("**/readings/**", async (route) => {
    if (route.request().method() === "POST" && !approvalInterrupted) {
      approvalInterrupted = true;
      await route.fetch();
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await approvalForm.getByRole("button", { name: "Approve variance" }).click();
  await expect(approvalForm.getByRole("alert")).toContainText(
    "Connection lost",
  );
  await page.unroute("**/readings/**");
  await approvalForm.getByRole("button", { name: "Approve variance" }).click();
  await expect(
    page.getByRole("button", { name: "Approve variance" }),
  ).toHaveCount(0);
  const approved = readState("demo");
  assert.ok(
    approved.readings
      .slice(3)
      .every(
        (r) => r.approval?.status === "approved" && r.history.length === 1,
      ),
  );
  assert.ok(approved.accounting.every((j) => eligible(approved, j)));
  assert.equal(approved.alerts.filter((a) => !a.read && a.ownerOnly).length, 0);
  await page.goto(base + "/readings");
  await expect(
    page.getByRole("heading", { name: /Pending approvals/ }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Add reading", exact: true }).click();
  const singleEntry = page
    .locator("form[data-ready=true]")
    .filter({ has: page.locator("input[name=action][value=station-reading]") });
  await singleEntry.locator('[data-nozzle-choice="n1"]').click();
  await singleEntry.getByLabel("Closing totalizer (L)").fill("124512");
  await singleEntry
    .getByRole("button", { name: "Continue to payments" })
    .click();
  await singleEntry.getByLabel("Cash (₹)").fill("110");
  await expect(
    singleEntry.locator(".reading-mismatch-notice:visible"),
  ).toContainText("Excess ₹5.79");
  await singleEntry.getByRole("button", { name: "Review reading" }).click();
  await singleEntry
    .getByRole("button", { name: "Save reading", exact: true })
    .click();
  await expect(page.locator(".capture-dialog")).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Pending approvals (1)" }),
  ).toBeVisible();
  const varianceCSV = await (
    await page.request.get(base + "/api/export?format=reading-sales")
  ).text();
  assert.ok(
    varianceCSV.includes("awaiting-owner-approval") &&
      varianceCSV.includes("-579"),
  );
  await page.getByRole("link", { name: "Open approvals" }).click();
  await expect(page.locator(".reading-approval-card form")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await expect(page.locator(".reading-approval-card")).toContainText(
    "Excess₹5.79",
  );
  await page.getByLabel("Approval note").fill("POS excess verified");
  await page.getByRole("button", { name: "Approve variance" }).click();
  await expect(
    page.getByText("No pending reading approvals", { exact: true }),
  ).toBeVisible();
  assert.equal(readState("demo").readings.at(-1)!.approval?.status, "approved");
  assert.deepEqual(errors, []);
  writeFileSync(
    `${artifacts}/validation.json`,
    JSON.stringify(
      {
        passed: true,
        layouts,
        rows: 3,
        minuteOnlyInput: true,
        sharedObservation: true,
        rollback: true,
        idempotentRetry: true,
        photo: true,
        mixedUnits: true,
        credit: true,
        combinedPayments: true,
        nozzleIcons: true,
        fourFieldsOnly: true,
        mismatchSubmission: true,
        ownerNotification: true,
        ownerApproval: true,
        approvalRetry: true,
        stages: ["Meter", "Payments", "Confirm"],
        channels: ["Cash", "UPI", "Card", "Customer credit"],
      },
      null,
      2,
    ),
  );
  console.log(
    "Batch reading browser suite passed: three nozzles, shared minute-only time, combined Cash/UPI/Card/Customer credit, Meter/Payments/Confirm, photos, rollback, uncertain-response retries, draft retention, icons, shortage/excess submissions, owner notifications and audited approvals at five responsive widths.",
  );
} catch (error) {
  await page
    .screenshot({ path: `${artifacts}/failure.png`, fullPage: true })
    .catch(() => {});
  console.error(logs.slice(-5000));
  throw error;
} finally {
  await browser.close();
  server.kill("SIGTERM");
  await new Promise((resolve) => {
    if (server.exitCode !== null) resolve(null);
    else server.once("exit", resolve);
  });
  db.close();
  rmSync(temp, { recursive: true, force: true });
}

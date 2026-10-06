import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { db, readState } from "../src/lib/store";
import { SAMPLE_EMAIL, SAMPLE_TENANT } from "../src/lib/sample-data";
import { valueFor, rupees } from "../src/lib/domain";

// Read-only interaction checks against the existing three-year sample account.
const password = process.env.PUMP_SAMPLE_PASSWORD;
if (!password)
  throw new Error("Set PUMP_SAMPLE_PASSWORD for the sample owner.");
const base = process.env.PUMP_SAMPLE_URL ?? "http://127.0.0.1:3002";
const directory = "artifacts/interaction-review";
mkdirSync(directory, { recursive: true });
const fingerprint = () =>
  createHash("sha256")
    .update(
      JSON.stringify(
        db.prepare("SELECT id,state FROM tenants ORDER BY id").all(),
      ),
    )
    .digest("hex");
const before = fingerprint();
const state = readState(SAMPLE_TENANT);
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
page.setDefaultTimeout(30000);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error" && /hydrat|did not match|uncaught/i.test(m.text()))
    errors.push(m.text());
});
const goto = async (path: string) => {
  console.log(`Reviewing ${path}`);
  const r = await page.goto(base + path);
  assert.ok(r?.ok());
  await page.waitForLoadState("networkidle");
};
const screenshot = async (name: string) => {
  await page.waitForLoadState("networkidle");
  if (await page.locator(".capture-dialog[open]").count())
    await page
      .locator(".capture-dialog")
      .screenshot({ path: `${directory}/${name}.png`, caret: "initial" });
  else
    await page.screenshot({
      path: `${directory}/${name}.png`,
      fullPage: true,
      caret: "initial",
    });
};
const sizes: { route: string; width: number; height: number }[] = [];
async function fits(route: string, width: number) {
  await page.setViewportSize({ width, height: 1000 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    `${route} overflows ${width}px`,
  );
  assert.ok(
    await page
      .locator(".capture-dialog[open]")
      .evaluateAll((dialogs) =>
        dialogs.every((dialog) => dialog.scrollWidth <= dialog.clientWidth + 1),
      ),
    `${route} capture workspace overflows ${width}px`,
  );
  sizes.push({
    route,
    width,
    height: await page.evaluate(() => document.documentElement.scrollHeight),
  });
}
try {
  await goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(SAMPLE_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await Promise.all([
    page.waitForURL(base + "/"),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
  const outlet = state.outlets[0].id;
  await page
    .getByRole("combobox", { name: "Select pump" })
    .selectOption(outlet);
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page.locator(".outlet-switch button").click(),
  ]);
  await page.waitForLoadState("networkidle");
  let financialPosts = 0;
  await page.route("**/readings*", async (route) => {
    if (route.request().method() === "POST") {
      financialPosts++;
      await route.abort();
    } else await route.continue();
  });
  for (const route of [
    "/",
    "/readings",
    "/shifts",
    "/stock",
    "/fleet",
    "/accounting",
    "/finance",
  ]) {
    await goto(route);
    for (const width of [1440, 1024, 768, 390, 320]) await fits(route, width);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await screenshot(`${route.slice(1) || "overview"}-desktop`);
    await page.setViewportSize({ width: 390, height: 1000 });
    await screenshot(`${route.slice(1) || "overview"}-mobile`);
  }
  await goto("/readings");
  const entry = page
    .locator("form[data-ready=true]")
    .filter({ has: page.locator("input[name=action][value=station-reading]") });
  await expect(entry.getByLabel("Closing totalizer (L)")).toBeHidden();
  await page.getByRole("button", { name: "Add reading", exact: true }).click();
  for (const width of [1440, 1024, 768, 390])
    await fits("nozzle chooser", width);
  await fits("nozzle chooser", 320);
  await screenshot("nozzle-chooser-mobile");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await screenshot("nozzle-chooser-desktop");
  await entry.locator("[data-nozzle-choice]").first().click();
  const selected = await entry.locator("input[name=nozzle]").inputValue();
  const nozzle = state.nozzles.find((n) => n.id === selected)!;
  const product = state.products.find((p) => p.id === nozzle.product)!;
  const closing = Number((nozzle.meter + 100).toFixed(3));
  await expect(
    entry.getByRole("button", { name: "Continue to payments" }),
  ).toBeDisabled();
  await entry
    .getByLabel("Closing totalizer (L)")
    .fill(String(nozzle.meter - 1));
  await expect(
    entry.getByRole("button", { name: "Continue to payments" }),
  ).toBeDisabled();
  await entry.getByLabel("Closing totalizer (L)").fill(String(closing));
  const sale = valueFor(100, product.price);
  await expect(entry.getByTestId("calculated-sale")).toHaveText(rupees(sale));
  for (const width of [1440, 1024, 768, 390]) await fits("meter step", width);
  await fits("meter step", 320);
  await screenshot("meter-step-mobile");
  // Enter moves to the next step and cannot post a partial reading.
  await entry.getByLabel("Closing totalizer (L)").press("Enter");
  await expect(
    entry.getByRole("button", { name: "Split payment" }),
  ).toHaveCount(0);
  await expect(
    entry.getByRole("button", { name: "Review reading" }),
  ).toBeEnabled();
  await expect(entry.locator(".reading-mismatch-notice:visible")).toContainText(
    "Owner approval required.",
  );
  await entry.getByLabel("Customer credit (₹)").fill((sale / 100).toFixed(2));
  await expect(
    entry.getByLabel("Credit customer", { exact: true }),
  ).toBeVisible();
  await entry.getByRole("button", { name: "Review reading" }).click();
  await expect(
    entry.getByLabel("Credit customer", { exact: true }),
  ).toBeFocused();
  await entry.getByLabel("Customer credit (₹)").fill("0");
  await entry.getByLabel("UPI (₹)").fill((sale / 100).toFixed(2));
  await expect(entry.getByLabel("Cash (₹)")).toBeVisible();
  await entry.getByLabel("UPI (₹)").fill("0");
  await entry.getByLabel("Cash (₹)").fill((sale / 100).toFixed(2));
  await expect(entry.getByTestId("payment-balance")).toContainText("Matched");
  for (const width of [1440, 1024, 768, 390, 320])
    await fits("payments step", width);
  await screenshot("payments-step-mobile");
  await entry.getByRole("button", { name: "Back to meter" }).click();
  await expect(
    entry.getByRole("heading", {
      name: "Meter reading",
      exact: true,
    }),
  ).toBeFocused();
  await expect(entry.getByLabel("Closing totalizer (L)")).toHaveValue(
    String(closing),
  );
  await entry.getByRole("button", { name: "Continue to payments" }).click();
  await expect(entry.getByLabel("Cash (₹)")).toHaveValue(
    (sale / 100).toFixed(2),
  );
  await entry.getByRole("button", { name: "Review reading" }).click();
  await expect(entry.getByLabel("Reference")).not.toHaveValue("");
  await entry.getByLabel("Reference").fill("READONLY-UI-PREVIEW");
  await entry.getByLabel("Totalizer photo (optional)").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await entry.getByRole("button", { name: "Back to payments" }).click();
  const data = await entry.evaluate((form) => {
    const d = new FormData(form as HTMLFormElement);
    return {
      closing: d.get("closing"),
      at: d.get("at"),
      cash: d.get("cash"),
      reference: d.get("reference"),
      photo: (d.get("attachment") as File).name,
    };
  });
  assert.deepEqual(data, {
    closing: String(closing),
    at: "",
    cash: (sale / 100).toFixed(2),
    reference: "READONLY-UI-PREVIEW",
    photo: "test.png",
  });
  await entry.getByRole("button", { name: "Review reading" }).click();
  for (const width of [1440, 1024, 768, 390]) await fits("review step", width);
  await fits("review step", 320);
  await screenshot("review-step-mobile");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await screenshot("review-step-desktop");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Resume reading", exact: true }),
  ).toBeFocused();
  await page
    .getByRole("button", { name: "Resume reading", exact: true })
    .click();
  await expect(entry.getByLabel("Reference")).toHaveValue(
    "READONLY-UI-PREVIEW",
  );
  await expect(entry.getByAltText("Meter evidence attached")).toBeVisible();
  await expect(
    entry.getByRole("button", { name: "Save reading", exact: true }),
  ).toBeEnabled();
  await entry.getByRole("button", { name: "Cancel", exact: true }).click();
  await page
    .getByRole("button", { name: "Resume reading", exact: true })
    .click();
  await expect(entry.getByLabel("Reference")).toHaveValue(
    "READONLY-UI-PREVIEW",
  );
  await expect(entry.getByAltText("Meter evidence attached")).toBeVisible();
  await page
    .getByRole("button", { name: "Close reading workspace", exact: true })
    .click();
  assert.equal(financialPosts, 0, "A draft step triggered a financial POST");
  await goto("/readings");
  const record = page.locator("[data-reading-id]").first();
  await expect(record.locator(".history-reference")).toBeHidden();
  await record.locator(".activity-details summary").click();
  await expect(record.locator(".history-reference")).toBeVisible();
  await expect(
    record.getByText("Opening meter", { exact: true }),
  ).toBeVisible();
  await page.locator(".filter-drawer > summary").click();
  await fits("expanded reading filters", 320);
  await screenshot("reading-filters-mobile");
  await page.getByLabel("Filter history by fuel").selectOption("Petrol:L");
  await page.locator(".filter-drawer > summary").click();
  await expect(
    page.getByRole("button", { name: "Fuel: Petrol ×" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fuel: Petrol ×" }).click();
  await expect(page.getByLabel("Active reading filters")).toHaveCount(0);
  await goto("/shifts");
  await page.locator(".entry-workspace > summary").click();
  const assignment = page.locator("form[data-ready=true]").filter({
    has: page.locator("input[name=action][value=employee-shift-create]"),
  });
  const employee = assignment.locator("input[name=employees]").first();
  const employeeId = await employee.inputValue();
  await employee.check();
  await assignment
    .getByRole("searchbox", { name: "Search employees to assign" })
    .fill("no-such-employee");
  await expect(assignment.getByRole("status")).toContainText("1 selected");
  assert.deepEqual(
    await assignment.evaluate((f) =>
      new FormData(f as HTMLFormElement).getAll("employees"),
    ),
    [employeeId],
  );
  await assignment.evaluate((f) => (f as HTMLFormElement).reset());
  await expect(assignment.getByRole("status")).toContainText("0 selected");
  await expect(
    assignment.getByRole("searchbox", { name: "Search employees to assign" }),
  ).toHaveValue("");
  await fits("searchable employee assignment", 320);
  await screenshot("employee-assignment-mobile");
  await page.locator(".crew-members summary").first().click();
  await expect(page.locator(".member-chips").first()).toBeVisible();
  await fits("expanded shift team", 320);
  await goto("/stock");
  await page.locator(".delivery-card summary").first().click();
  await expect(
    page
      .locator(".delivery-card")
      .first()
      .getByText("Delivery reference", { exact: true }),
  ).toBeVisible();
  await fits("expanded delivery", 320);
  await page.locator(".compact-period > summary").click();
  await fits("expanded date period", 320);
  await goto("/fleet");
  const accountSelector = page.getByRole("combobox", { name: "Fleet account" });
  const accounts = state.customers.filter((c) => c.outlets.includes(outlet));
  if (accounts.length > 1) {
    await accountSelector.selectOption(accounts[1].id);
    await expect(
      page.locator(".fleet-vehicle-card:visible h3").first(),
    ).toHaveText(
      state.vehicles.find((v) => v.customer === accounts[1].id)!.registration,
    );
    await accountSelector.selectOption(accounts[0].id);
  }
  const vehicle = page.locator(".fleet-vehicle-card").first();
  await expect(vehicle.getByLabel("Daily limit (₹)")).toBeHidden();
  await vehicle.locator(".fleet-edit summary").click();
  await expect(vehicle.getByLabel("Daily limit (₹)")).toBeVisible();
  await fits("vehicle editor", 320);
  await screenshot("vehicle-editor-mobile");
  await page.getByText("+ Add vehicle", { exact: true }).first().click();
  await fits("add vehicle", 320);
  assert.deepEqual(errors, []);
  assert.equal(
    fingerprint(),
    before,
    "Interaction review changed a tenant's operational data",
  );
  writeFileSync(
    `${directory}/validation.json`,
    JSON.stringify(
      {
        passed: true,
        allTenantDataUnchanged: true,
        snapshotReview: process.env.PUMP_REVIEW_SNAPSHOT === "1",
        guidedDraftPreservesPhoto: true,
        noPartialFinancialPosts: true,
        disclosureAndFilters: true,
        sizes,
      },
      null,
      2,
    ),
  );
  console.log(
    "Guided entry, keyboard progress, retained draft/photo, expandable records, removable filters, fleet editor and 320–1440px sample layouts passed. All tenant data unchanged.",
  );
} finally {
  await browser.close();
  db.close();
}

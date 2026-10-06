import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { SAMPLE_EMAIL, SAMPLE_TENANT } from "../src/lib/sample-data";
import { db, readState } from "../src/lib/store";
import { rupees, compactRupees } from "../src/lib/domain";
import {
  resolvePeriod,
  salesSummary,
  salesBuckets,
} from "../src/lib/reporting";
import { filterPostings } from "../src/lib/accounting";

const password = process.env.PUMP_SAMPLE_PASSWORD;
if (!password)
  throw new Error(
    "Set PUMP_SAMPLE_PASSWORD to the owner password printed by sample:data.",
  );
const base = process.env.PUMP_SAMPLE_URL ?? "http://127.0.0.1:3002";
const s = readState(SAMPLE_TENANT);
const fingerprint = () =>
  createHash("sha256")
    .update(
      String(
        db.prepare("SELECT state FROM tenants WHERE id=?").get(SAMPLE_TENANT)!
          .state,
      ),
    )
    .digest("hex");
const before = fingerprint();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
page.setDefaultTimeout(60000);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const timings: { path: string; milliseconds: number }[] = [];
const goto = async (path: string) => {
  const start = Date.now();
  const response = await page.goto(base + path);
  assert.ok(response?.ok(), `${path}: HTTP ${response?.status()}`);
  await expect(page.locator("h1")).toBeVisible();
  timings.push({ path, milliseconds: Date.now() - start });
  console.log(`Checked ${path} (${Date.now() - start} ms)`);
};
const selectPump = async (outlet: string) => {
  await page
    .getByRole("combobox", { name: "Select pump" })
    .selectOption(outlet);
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page
      .locator("form.outlet-switch")
      .getByRole("button", { name: "Switch" })
      .click(),
  ]);
  await page.waitForLoadState("networkidle");
};
try {
  await goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(SAMPLE_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await Promise.all([
    page.waitForURL(base + "/"),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
  await expect(page.locator(".sample-note summary")).toBeVisible();
  assert.deepEqual(
    await page
      .getByRole("combobox", { name: "Select pump" })
      .locator("option")
      .allTextContents(),
    ["All pumps", ...s.outlets.map((o) => o.name)],
  );
  for (const outlet of s.outlets) {
    await selectPump(outlet.id);
    await goto("/readings");
    const count = s.readings.filter((r) => r.outlet === outlet.id).length;
    await expect(page.locator(".history-result-count")).toContainText(
      `${count} of ${count} readings`,
    );
    await expect(page.locator("[data-reading-id]")).toHaveCount(15);
  }
  await selectPump("all");
  await goto("/readings");
  await expect(page.locator(".topbar")).toContainText("All pumps / Readings");
  await expect(page.locator(".history-result-count")).toContainText(
    `${s.readings.length} of ${s.readings.length} readings`,
  );
  const first = await page.locator(".history-reference").first().textContent();
  await page
    .getByRole("navigation", { name: "Reading history pages" })
    .getByRole("button", { name: "Next", exact: true })
    .click();
  await expect(page.locator(".history-reference").first()).not.toHaveText(
    first!,
  );
  await page
    .getByRole("spinbutton", { name: "Reading history page number" })
    .fill(String(Math.ceil(s.readings.length / 15)));
  await expect(page.locator(".history-reference").last()).toContainText(
    s.readings[0].businessDate,
  );
  await page
    .getByRole("searchbox", { name: "Search reading history" })
    .fill(s.readings[0].businessDate);
  await expect(page.locator(".history-result-count")).toContainText(
    `26 of ${s.readings.length} readings`,
  );
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await page.locator(".filter-drawer summary").click();
  await page.getByLabel("Filter history by fuel").selectOption("CNG:kg");
  await page.getByLabel("Reading history from date").fill("2026-10-03");
  await page.getByLabel("Reading history to date").fill("2026-10-05");
  const cngReadings = s.readings.filter(
    (r) =>
      r.unit === "kg" &&
      r.businessDate >= "2026-10-03" &&
      r.businessDate <= "2026-10-05",
  );
  await expect(page.locator(".history-result-count")).toContainText(
    `${cngReadings.length} of ${s.readings.length} readings`,
  );
  await expect(page.locator(".history-result-count")).toContainText(
    rupees(cngReadings.reduce((n, r) => n + r.sale, 0)),
  );
  const filteredLink = page.getByRole("link", {
    name: "Export matching readings",
  });
  const filteredCsv = await page.request.get(
    base + (await filteredLink.getAttribute("href")),
  );
  assert.ok(filteredCsv.ok());
  const filteredLines = (await filteredCsv.text()).split("\r\n");
  assert.equal(filteredLines.length - 1, cngReadings.length);
  assert.ok(
    filteredLines[0].includes("Opening meter") &&
      filteredLines[0].includes("Pump"),
  );
  assert.equal(
    filteredLines
      .slice(1)
      .reduce(
        (n, row) =>
          n + Number([...row.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)][3][1]),
        0,
      ),
    cngReadings.reduce((n, r) => n + r.sale, 0),
  );
  await page.getByLabel("Reading history from date").fill("2026-10-06");
  await expect(
    page.getByTestId("reading-history").getByRole("alert"),
  ).toContainText("valid date range");
  await expect(filteredLink).toHaveCount(0);
  assert.equal(
    (
      await page.request.get(
        base + "/api/export?format=reading-sales&from=2026-02-30",
      )
    ).status(),
    400,
  );

  await goto("/");
  const currentPeriod = resolvePeriod(s),
    periodTotal = salesSummary(s, currentPeriod).sale;
  await expect(page.locator(".summary-strip strong").first()).toHaveAttribute(
    "title",
    rupees(periodTotal),
  );
  const selectedSale = salesBuckets(
    salesSummary(s, currentPeriod),
    currentPeriod,
  ).findLast((b) => b.sale > 0)!.sale;
  await expect(page.getByTestId("period-selected-sale")).toHaveText(
    compactRupees(selectedSale),
  );
  await page.locator(".compact-period > summary").click();
  await page
    .locator(".period-presets")
    .getByRole("link", { name: "All history", exact: true })
    .click();
  await expect(page.locator(".summary-strip strong").first()).toHaveAttribute(
    "title",
    rupees(s.readings.reduce((n, r) => n + r.sale, 0)),
  );
  await expect(page.locator(".performance-bars button")).toHaveCount(37);
  await page.locator(".performance-bars button").first().click();
  await expect(
    page.getByRole("link", { name: "View records", exact: false }),
  ).toHaveAttribute("href", "/reports?from=2023-10-06&to=2023-10-31");
  await page.getByRole("link", { name: "View records", exact: false }).click();
  await page.waitForURL((url) => url.pathname === "/reports");
  assert.ok(
    new URL(page.url()).searchParams.get("from") === s.readings[0].businessDate,
  );
  assert.equal(new URL(page.url()).searchParams.get("to"), "2023-10-31");
  const interval = resolvePeriod(s, { from: "2023-10-06", to: "2023-10-31" });
  await expect(page.locator(".summary-strip strong").first()).toHaveAttribute(
    "title",
    rupees(salesSummary(s, interval).sale),
  );
  await goto("/analytics?period=all");
  await expect(page.locator(".fuel-performance")).toHaveCount(3);
  await expect(page.locator(".fuel-performance.cng strong")).toContainText(
    "kg",
  );
  await selectPump(s.outlets[0].id);
  assert.equal(
    new URL(page.url()).pathname,
    "/analytics",
    "Pump switching should keep the current module",
  );
  await expect(page.locator(".topbar")).toContainText(s.outlets[0].name);
  await selectPump("all");
  await goto(
    "/accounting?q=" + encodeURIComponent(s.readings.at(-1)!.reference),
  );
  const matchingJobs = filterPostings(s, s.accounting, {
    q: s.readings.at(-1)!.reference,
  });
  const matchedJobsCsv = await page.request.get(
    base +
      (await page
        .getByRole("link", { name: "Download accounting CSV", exact: true })
        .getAttribute("href")),
  );
  assert.equal(
    (await matchedJobsCsv.text()).split("\r\n").length - 1,
    matchingJobs.length,
  );
  assert.ok(matchingJobs.length > 0);
  await goto("/finance?status=unmatched");
  await expect(
    page.getByText("No settlements match this period and status."),
  ).toBeVisible();
  await goto("/shifts?status=scheduled");
  await expect(
    page.getByText("No employee shifts match these filters."),
  ).toBeVisible();
  await goto("/reports?from=2024-04-01&to=2025-03-31");
  const csv = await page.request.get(
    base + "/api/export?format=sales&from=2024-04-01&to=2025-03-31",
  );
  assert.equal((await csv.text()).split("\r\n").length - 1, 9490);
  const accounting = await page.request.get(
    base + "/api/export?format=accounting",
  );
  assert.equal(
    (await accounting.text()).split("\r\n").length - 1,
    s.accounting.length,
  );
  const xml = await page.request.get(base + "/api/export?format=tally");
  assert.ok(xml.ok());
  const vouchers = (await xml.text()).match(/<VOUCHER\b[\s\S]*?<\/VOUCHER>/g)!;
  assert.equal(vouchers.length, s.accounting.length);
  for (const v of vouchers)
    assert.equal(
      [...v.matchAll(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g)].reduce(
        (sum, m) => sum + Math.round(Number(m[1]) * 100),
        0,
      ),
      0,
    );
  for (const route of [
    "/",
    "/setup",
    "/shifts",
    "/stock",
    "/finance",
    "/accounting",
    "/customers",
    "/reports",
    "/analytics",
    "/fleet",
    "/deliveries",
    "/settings",
  ])
    await goto(route);
  await goto("/accounting?page=2");
  await expect(page.locator(".history-pagination")).toContainText("Page 2");
  await goto("/");
  await page.screenshot({
    path: "artifacts/sample-three-pumps-desktop.png",
    fullPage: true,
  });
  await selectPump(s.outlets[2].id);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const route of [
      "/",
      "/readings",
      "/stock",
      "/finance",
      "/accounting",
      "/reports",
    ]) {
      await goto(route);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `${route} overflow at ${width}`,
      );
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await goto("/readings");
  await page.screenshot({
    path: "artifacts/sample-cng-readings-mobile.png",
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  assert.equal(
    fingerprint(),
    before,
    "Read-only browser checks changed operational sample data",
  );
  writeFileSync(
    "artifacts/sample-browser-validation.json",
    JSON.stringify(
      {
        passed: true,
        tenantDataUnchanged: true,
        readings: s.readings.length,
        accounting: s.accounting.length,
        fiscalYearCsvRows: 9490,
        widths: [1440, 390, 320],
        periodFilters: true,
        groupedFuelUnits: true,
        chartDrilldown: true,
        filteredExports: true,
        dateValidation: true,
        timings,
      },
      null,
      2,
    ),
  );
  console.log(
    "Sample account login, three-pump switching, full history pagination/search, FY CSV, balanced accounting XML, major pages and mobile layouts passed. Tenant data unchanged.",
  );
} finally {
  await browser.close();
  db.close();
}

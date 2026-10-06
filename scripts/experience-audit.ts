import { chromium, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { db, readState } from "../src/lib/store";
import { SAMPLE_EMAIL, SAMPLE_TENANT } from "../src/lib/sample-data";

const password = process.env.PUMP_SAMPLE_PASSWORD;
if (!password)
  throw new Error("Set PUMP_SAMPLE_PASSWORD for the sample account.");
const directory = `artifacts/experience-${process.env.PUMP_AUDIT_STAGE ?? "before"}`;
mkdirSync(directory, { recursive: true });
const base = process.env.PUMP_SAMPLE_URL ?? "http://127.0.0.1:3002";
const s = readState(SAMPLE_TENANT);
const hash = () =>
  createHash("sha256")
    .update(
      String(
        db.prepare("SELECT state FROM tenants WHERE id=?").get(SAMPLE_TENANT)!
          .state,
      ),
    )
    .digest("hex");
const before = hash();
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (message) => {
  if (
    message.type() === "error" &&
    /hydrat|did not match|uncaught/i.test(message.text())
  )
    errors.push(message.text());
});
const screens: object[] = [];
try {
  await page.goto(`${base}/login`);
  await page.getByLabel("Email", { exact: true }).fill(SAMPLE_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await Promise.all([
    page.waitForURL(`${base}/`),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
  await page.getByRole("combobox", { name: "Select pump" }).selectOption("all");
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page.locator(".outlet-switch button").click(),
  ]);
  const routes = [
    "/",
    "/analytics",
    "/reports",
    "/readings",
    `/readings/${s.readings.at(-1)!.id}`,
    "/shifts",
    `/shifts/${s.employeeShifts.at(-1)!.id}`,
    "/stock",
    "/finance",
    "/accounting",
    "/customers",
    "/fleet",
    "/deliveries",
    "/loyalty",
    "/setup",
    "/settings",
    "/onboarding",
  ];
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [index, route] of routes.entries()) {
      const started = Date.now();
      const response = await page.goto(base + route);
      await expect(page.locator("h1")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const info = await page.evaluate(() => ({
        title: document.querySelector("h1")?.textContent,
        headings: [...document.querySelectorAll("h2")].map(
          (h) => h.textContent,
        ),
        height: document.documentElement.scrollHeight,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        tables: document.querySelectorAll("table").length,
        forms: document.querySelectorAll("form").length,
        summary: [...document.querySelectorAll(".summary-strip")].map(
          (x) => x.textContent,
        ),
      }));
      await page.screenshot({
        path: `${directory}/${String(index).padStart(2, "0")}-${width}.png`,
        animations: "disabled",
        caret: "initial",
      });
      if (
        process.env.PUMP_AUDIT_STAGE === "after" &&
        [0, 1, 3, 7, 8, 9, 10].includes(index)
      )
        await page.screenshot({
          path: `${directory}/${String(index).padStart(2, "0")}-${width}-full.png`,
          fullPage: true,
          animations: "disabled",
          caret: "initial",
        });
      screens.push({
        route,
        width,
        status: response?.status(),
        milliseconds: Date.now() - started,
        ...info,
      });
      console.log(`${width} ${route} (${info.height}px)`);
    }
  }
  if (before !== hash()) throw new Error("Audit changed operational records.");
  writeFileSync(
    `${directory}/screens.json`,
    JSON.stringify({ dataUnchanged: true, errors, screens }, null, 2),
  );
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  await browser.close();
  db.close();
}

import { chromium, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

// Run against production CSS ordering and an isolated database, after npm run build.
const temp = mkdtempSync(join(tmpdir(), "pump-visual-"));
const env = {
  ...process.env,
  PUMP_REGISTRATION_ENABLED: "1",
  PUMP_LEDGER_DB: join(temp, "test.sqlite"),
  PUMP_BUILD_DIR: ".next-build",
  NEXT_TELEMETRY_DISABLED: "1",
};
const seeded = execFileSync(
  process.execPath,
  ["node_modules/tsx/dist/cli.mjs", "scripts/demo.ts"],
  { env, encoding: "utf8" },
);
const password = seeded.match(/owner: owner@demo.local  password: (\S+)/)![1];
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3103",
  ],
  { env, stdio: ["ignore", "pipe", "pipe"] },
);
let logs = "";
server.stdout?.on("data", (b) => (logs += String(b)));
server.stderr?.on("data", (b) => (logs += String(b)));
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1440, height: 1050 },
  reducedMotion: "reduce",
});
const base = "http://127.0.0.1:3103";
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (message) => {
  if (
    message.type() === "error" &&
    /hydrat|did not match|uncaught/i.test(message.text())
  )
    errors.push(message.text());
});
const goto = async (path: string) => {
  await page.goto(base + path);
  await expect(page.locator("h1, .login-form h2").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
};
const widths = [320, 390, 768, 1024, 1440];
async function checkLayout(path: string) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 1050 });
    const overflowing = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter(
          (el) =>
            el.getBoundingClientRect().right > innerWidth + 1 &&
            getComputedStyle(el).position !== "fixed",
        )
        .slice(0, 12)
        .map(
          (el) =>
            `${el.tagName}.${el.className}: ${Math.round(el.getBoundingClientRect().right)}`,
        ),
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `${path} overflows at ${width}px: ${overflowing.join(", ")}`,
    );
    assert.ok(
      await page
        .locator(".capture-dialog[open]")
        .evaluateAll((dialogs) =>
          dialogs.every(
            (dialog) => dialog.scrollWidth <= dialog.clientWidth + 1,
          ),
        ),
      `${path} dialog overflows at ${width}px`,
    );
    if (path === "/" && width <= 700) {
      const overlaps = await page.evaluate(() => {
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
      });
      assert.equal(
        overlaps,
        false,
        `Overview photo overlaps text or action at ${width}px`,
      );
    }
  }
}
try {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error(logs);
    try {
      if ((await fetch(base + "/login")).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  for (const path of ["/welcome", "/register", "/login", "/mobile"]) {
    await goto(path);
    await checkLayout(path);
    if (path === "/welcome" || path === "/login") {
      await expect
        .poll(() =>
          page
            .locator(".station-photo-image")
            .evaluateAll((images) =>
              images.every(
                (img) =>
                  (img as HTMLImageElement).complete &&
                  (img as HTMLImageElement).naturalWidth > 0,
              ),
            ),
        )
        .toBe(true);
    }
    if (path === "/welcome")
      await page.screenshot({
        caret: "initial",
        path: "artifacts/welcome-desktop.png",
        fullPage: true,
      });
    if (path === "/login")
      await page.screenshot({
        caret: "initial",
        path: "artifacts/login-desktop.png",
        fullPage: true,
      });
  }
  await goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@demo.local");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Station overview" }),
  ).toBeVisible();
  for (const path of [
    "/",
    "/setup",
    "/shifts",
    "/readings",
    "/stock",
    "/customers",
    "/finance",
    "/accounting",
    "/reports",
    "/analytics",
    "/fleet",
    "/loyalty",
    "/deliveries",
    "/onboarding",
    "/settings",
  ]) {
    await goto(path);
    await checkLayout(path);
    await expect(
      page.getByRole("button", { name: "Open navigation" }),
    ).toBeHidden();
    const nav = page.getByRole("navigation", {
      name: "Workspace",
      exact: true,
    });
    await expect(nav).toBeVisible();
    assert.equal(
      await nav.locator('[aria-current="page"]').count(),
      1,
      `Current-page marker: ${path}`,
    );
  }
  await goto("/readings");
  await page.getByRole("button", { name: "Add reading", exact: true }).click();
  await checkLayout("capture/nozzles");
  await page.locator("[data-nozzle-choice]").first().click();
  const meter = Number(
    (await page.locator(".previous-meter strong").innerText())
      .replace(/,/g, "")
      .replace(/[^0-9.]/g, ""),
  );
  await page.getByLabel("Closing totalizer (L)").fill(String(meter + 10));
  await checkLayout("capture/meter");
  await page.getByRole("button", { name: "Continue to payments" }).click();
  const paymentSale = await page
    .locator(".payment-sale-heading:visible strong")
    .innerText();
  await page
    .locator("form")
    .filter({
      has: page.locator('input[name="action"][value="station-reading"]'),
    })
    .getByLabel("UPI (₹)")
    .fill(paymentSale.replace(/[^0-9.]/g, ""));
  await checkLayout("capture/payments");
  await page.getByRole("button", { name: "Review reading" }).click();
  await checkLayout("capture/receipt");
  const headingClear = await page
    .locator(".capture-dialog")
    .evaluate((dialog) => {
      const header = dialog
        .querySelector(".capture-dialog-header")!
        .getBoundingClientRect();
      const heading = dialog
        .querySelector('[data-entry-step="2"] h3')!
        .getBoundingClientRect();
      return heading.top >= header.bottom;
    });
  assert.ok(headingClear, "Receipt heading is covered by the dialog header");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Resume reading", exact: true }),
  ).toBeFocused();
  await goto("/");
  await expect
    .poll(() =>
      page
        .locator(".station-photo-image")
        .evaluate(
          (img) =>
            (img as HTMLImageElement).complete &&
            (img as HTMLImageElement).naturalWidth > 0,
        ),
    )
    .toBe(true);
  await page.screenshot({
    caret: "initial",
    path: "artifacts/design-desktop.png",
    fullPage: true,
  });
  // The last navigation item stays reachable on short desktop screens.
  await page.setViewportSize({ width: 1440, height: 650 });
  await page
    .getByRole("navigation", { name: "Workspace", exact: true })
    .getByRole("link", { name: "Launch checklist" })
    .scrollIntoViewIfNeeded();
  await page
    .getByRole("navigation", { name: "Workspace", exact: true })
    .getByRole("link", { name: "Launch checklist" })
    .click();
  await expect(page).toHaveURL(/\/onboarding/);
  await goto("/");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    caret: "initial",
    path: "artifacts/design-mobile.png",
    fullPage: false,
  });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(
    page.getByRole("button", { name: "Close navigation" }),
  ).toHaveAttribute("aria-expanded", "true");
  await page.screenshot({
    caret: "initial",
    path: "artifacts/navigation-mobile.png",
    fullPage: false,
  });
  const sectionSearch = page.getByRole("dialog").getByLabel("Find a section");
  await sectionSearch.fill("reading");
  await expect(
    page
      .getByRole("navigation", { name: "Workspace", exact: true })
      .getByRole("link"),
  ).toHaveCount(1);
  await sectionSearch.fill("no-such-section");
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "No sections",
  );
  await page.getByRole("button", { name: "Clear section search" }).click();
  await page
    .getByRole("navigation", { name: "Workspace", exact: true })
    .getByRole("link", { name: "Station setup" })
    .focus();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Open navigation" }),
  ).toBeFocused();
  await expect(
    page.getByRole("navigation", { name: "Workspace", exact: true }),
  ).toBeHidden();
  const dock = page.getByRole("navigation", { name: "Quick navigation" });
  await expect(
    dock.getByRole("link", { name: "Overview", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await page.locator("footer").scrollIntoViewIfNeeded();
  await dock.getByRole("button", { name: "More sections" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    dock.getByRole("button", { name: "More sections" }),
  ).toBeFocused();
  await dock.getByRole("link", { name: "Readings", exact: true }).click();
  await expect(page).toHaveURL(/\/readings/);
  await page.getByRole("button", { name: "Add reading", exact: true }).click();
  await page.locator("[data-nozzle-choice]").first().click();
  await expect(page.getByLabel("Testing (L)", { exact: true })).toBeHidden();
  await page.locator("summary").filter({ hasText: "Adjustments" }).click();
  await expect(page.getByLabel("Testing (L)", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await goto("/");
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
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator(".content").evaluate(async (el) => {
    await Promise.all(
      el
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished.catch(() => {})),
    );
  });
  const actionBefore = await page
    .locator(".overview-hero .primary")
    .boundingBox();
  await page.locator(".station-scene").hover({ position: { x: 20, y: 20 } });
  assert.ok(
    await page
      .locator(".scene-object")
      .evaluate((el) =>
        (el as HTMLElement).style.getPropertyValue("--scene-y"),
      ),
    "Decorative pointer parallax responds",
  );
  assert.deepEqual(
    await page.locator(".overview-hero .primary").boundingBox(),
    actionBefore,
    "Photo motion keeps the reading action steady",
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "Photo depth does not cause page overflow",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Production visual suite passed: 19 screens and four capture states at 320/390/768/1024/1440px, desktop scrolling, mobile menu/focus, current-page markers, reduced motion and decorative parallax.",
  );
} catch (error) {
  await page
    .screenshot({ path: "artifacts/visual-failure.png", fullPage: true })
    .catch(() => {});
  throw error;
} finally {
  await browser.close();
  server.kill("SIGTERM");
  await new Promise<void>((resolve) => server.once("exit", () => resolve()));
  rmSync(temp, { recursive: true, force: true });
}

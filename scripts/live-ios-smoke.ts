import { webkit, devices, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";

// Public routes only. Never consume pilot access links or post station records.
const origin = new URL(process.env.PUMP_PUBLIC_URL || "https://52.77.43.35")
  .origin;
assert.equal(
  new URL(origin).protocol,
  "https:",
  "Live testing requires trusted HTTPS.",
);
const artifacts = "artifacts/ios/live";
mkdirSync(artifacts, { recursive: true });
const manifestResponse = await fetch(origin + "/manifest.webmanifest");
assert.equal(manifestResponse.status, 200);
assert.match(
  manifestResponse.headers.get("content-type") || "",
  /manifest\+json/,
);
const manifest = await manifestResponse.json();
assert.equal(manifest.display, "standalone");
assert.equal(manifest.start_url, "/login");
assert.equal(manifest.scope, "/");
assert.equal(manifest.short_name, "PumpLedger");
for (const icon of [
  ...manifest.icons,
  { src: "/icons/apple-touch-icon.png", sizes: "180x180" },
]) {
  const response = await fetch(new URL(icon.src, origin));
  assert.equal(response.status, 200, icon.src);
  assert.match(response.headers.get("content-type") || "", /image\/png/);
  const data = Buffer.from(await response.arrayBuffer());
  assert.equal(data.readUInt32BE(16), Number(icon.sizes.split("x")[0]));
  assert.equal(data.readUInt32BE(20), Number(icon.sizes.split("x")[1]));
}
const browser = await webkit.launch();
const results: { profile: string; routes: number }[] = [];
const errors: string[] = [];
try {
  for (const profile of ["iPhone SE", "iPhone 13", "iPad Mini"]) {
    assert.ok(devices[profile], `Missing device profile ${profile}`);
    const context = await browser.newContext({
      ...devices[profile],
      reducedMotion: "reduce",
      ignoreHTTPSErrors: false,
    });
    const page = await context.newPage();
    page.on("pageerror", (error) =>
      errors.push(`${profile}: ${error.message}`),
    );
    for (const route of ["/ios", "/login", "/mobile", "/welcome"]) {
      const response = await page.goto(origin + route, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForLoadState("networkidle");
      assert.equal(response?.status(), 200, `${profile} ${route}`);
      await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
        "href",
        "/manifest.webmanifest",
      );
      await expect(
        page.locator('link[rel="apple-touch-icon"]'),
      ).toHaveAttribute("href", "/icons/apple-touch-icon.png");
      const capable = page.locator(
        'meta[name="apple-mobile-web-app-capable"], meta[name="mobile-web-app-capable"]',
      );
      assert.ok(await capable.count());
      for (const meta of await capable.all())
        await expect(meta).toHaveAttribute("content", "yes");
      await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
        "content",
        /viewport-fit=cover/,
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `${profile} ${route}: page overflow`,
      );
      if (route === "/ios") {
        await expect(
          page.getByRole("heading", {
            name: "Install PumpLedger",
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          page.getByRole("heading", {
            name: "Add to Home Screen",
            exact: true,
          }),
        ).toBeVisible();
        await page.getByRole("link", { name: "Sign in", exact: true }).click();
        await page.waitForURL(origin + "/login");
        await page.waitForLoadState("networkidle");
        await page.goto(origin + "/ios", { waitUntil: "domcontentloaded" });
        await page.waitForLoadState("networkidle");
      }
      if (route === "/login") {
        const photo = page.locator(".login-station-photo img");
        await expect(photo).toHaveAttribute(
          "src",
          "/images/station-forecourt-v1.webp",
        );
        if (profile === "iPad Mini") {
          await expect(photo).toHaveJSProperty("complete", true);
          assert.ok(
            await photo.evaluate((el: HTMLImageElement) => el.naturalWidth > 0),
          );
        }
        assert.ok(
          await page
            .getByLabel("Email", { exact: true })
            .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 16),
        );
        await expect(
          page.getByRole("link", { name: "Install on iPhone" }),
        ).toBeVisible();
        await page.getByRole("link", { name: "Install on iPhone" }).click();
        await page.waitForURL(origin + "/ios");
        await expect(
          page.getByRole("heading", {
            name: "Install PumpLedger",
            exact: true,
          }),
        ).toBeVisible();
        await page.getByRole("link", { name: "Sign in", exact: true }).click();
        await page.waitForURL(origin + "/login");
        await page.waitForLoadState("networkidle");
      }
      await page.screenshot({
        path: `${artifacts}/${profile.replaceAll(" ", "-")}-${route.slice(1)}.png`,
        fullPage: true,
      });
    }
    await page.goto(origin + manifest.start_url, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForURL(origin + "/login");
    await page.waitForLoadState("networkidle");
    await page.goto(origin + "/readings", { waitUntil: "domcontentloaded" });
    await page.waitForURL(origin + "/login");
    await page.waitForLoadState("networkidle");
    assert.equal(
      (await page.request.get(origin + "/api/notifications")).status(),
      401,
    );
    results.push({ profile, routes: 4 });
    await page.waitForLoadState("networkidle");
    await context.close();
  }
  assert.deepEqual(errors, []);
  writeFileSync(
    `${artifacts}/validation.json`,
    JSON.stringify(
      {
        passed: true,
        checkedAt: new Date().toISOString(),
        origin,
        browser: "WebKit",
        trustedHttps: true,
        manifest: true,
        appleTouchIcon: true,
        standaloneMetadata: true,
        startUrlAuthentication: true,
        publicRoutesOnly: true,
        stationWrites: 0,
        results,
        physicalDevice: false,
        actualHomeScreenInstallationTested: false,
      },
      null,
      2,
    ),
  );
  console.log(
    "Live iOS web checks passed: trusted HTTPS, standalone manifest, launcher icons, 12 public screens across iPhone SE, iPhone 13 and iPad Mini. No pilot records written. Physical Home Screen installation remains a device check.",
  );
} finally {
  await browser.close();
}

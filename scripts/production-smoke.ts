import { chromium, webkit, devices, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:https";
import { request as httpRequest } from "node:http";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const ios = process.argv.includes("--ios");
const artifacts = ios ? "artifacts/ios/local" : "artifacts/production";
const temporary = mkdtempSync(join(tmpdir(), "pump-production-smoke-"));
const database = join(temporary, "pilot.sqlite"),
  origin = "https://localhost:3108";
const env = {
  ...process.env,
  NODE_ENV: "production" as const,
  PUMP_LEDGER_DB: database,
  PUMP_BUILD_DIR: ".next-build",
  PUMP_PUBLIC_URL: "https://pump.example.test",
  PUMP_REGISTRATION_ENABLED: "0",
  NEXT_TELEMETRY_DISABLED: "1",
  PORT: "3107",
};
process.env.PUMP_LEDGER_DB = database;
const config = join(temporary, "pilot.json"),
  activationFile = join(temporary, "activation.json");
writeFileSync(
  config,
  JSON.stringify({
    ownerName: "Pilot owner",
    ownerEmail: "owner@pilot.example.test",
    organization: "Pilot fuels",
    stationName: "Pilot pump",
  }),
);
execFileSync(
  process.execPath,
  [
    "--import",
    "tsx",
    "scripts/provision-pilot.ts",
    "--config",
    config,
    "--activation-file",
    activationFile,
  ],
  { env, stdio: "pipe" },
);
const activation = JSON.parse(readFileSync(activationFile, "utf8"));
const { db, users, readState } = await import("../src/lib/store");
const { execute } = await import("../src/lib/service");
const owner = {
  ...users(String(db.prepare("SELECT id FROM tenants").get()!.id))[0],
  outlet: "main",
};
execute(owner, "product", { name: "Petrol", price: "100", unit: "L" });
execute(owner, "tank", {
  name: "Petrol tank",
  product: readState(owner.tenant).products[0].id,
  capacity: "10000",
  opening: "5000",
});
execute(owner, "nozzle", {
  name: "Petrol 1",
  tank: readState(owner.tenant).tanks[0].id,
  meter: "1000",
});
const nozzle = readState(owner.tenant).nozzles[0].id;
if (ios) {
  execute(owner, "nozzle", {
    name: "Petrol 2",
    tank: readState(owner.tenant).tanks[0].id,
    meter: "2000",
  });
  execute(owner, "customer", {
    name: "iOS test fleet",
    model: "postpaid",
    limit: "10000",
  });
}
execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-keyout",
    join(temporary, "tls.key"),
    "-out",
    join(temporary, "tls.pem"),
    "-days",
    "1",
    "-nodes",
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=DNS:localhost,IP:127.0.0.1",
  ],
  { stdio: "pipe" },
);
const proxy = createServer(
  {
    key: readFileSync(join(temporary, "tls.key")),
    cert: readFileSync(join(temporary, "tls.pem")),
  },
  (incoming, response) => {
    const upstream = httpRequest(
      {
        hostname: "127.0.0.1",
        port: 3107,
        method: incoming.method,
        path: incoming.url,
        headers: {
          ...incoming.headers,
          "x-forwarded-proto": "https",
          "x-forwarded-host": incoming.headers.host,
        },
      },
      (result) => {
        response.writeHead(result.statusCode ?? 502, {
          ...result.headers,
          "strict-transport-security": "max-age=31536000",
        });
        result.pipe(response);
      },
    );
    upstream.on("error", () => {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    });
    incoming.pipe(upstream);
  },
);
await new Promise<void>((resolve) => proxy.listen(3108, "localhost", resolve));
let server: ReturnType<typeof spawn> | undefined,
  logs = "";
async function stop() {
  if (!server || server.exitCode !== null) return;
  const running = server;
  running.kill("SIGTERM");
  await new Promise<void>((resolve) => running.once("exit", () => resolve()));
}
async function start(open = false, file = database) {
  server = spawn(
    process.execPath,
    open
      ? [
          "node_modules/next/dist/bin/next",
          "start",
          "--hostname",
          "127.0.0.1",
          "--port",
          "3107",
        ]
      : ["scripts/serve-production.mjs"],
    {
      env: {
        ...env,
        PUMP_LEDGER_DB: file,
        PUMP_REGISTRATION_ENABLED: open ? "1" : "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  server.stdout?.on("data", (value) => (logs += value));
  server.stderr?.on("data", (value) => (logs += value));
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null)
      throw new Error("Production server exited during startup.");
    try {
      if ((await fetch("http://127.0.0.1:3107/api/health")).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Production server failed to start.");
}
const browser = await (ios ? webkit : chromium).launch();
const context = await browser.newContext({
  ...(ios ? devices["iPhone 13"] : { viewport: { width: 1440, height: 1000 } }),
  ignoreHTTPSErrors: true,
  reducedMotion: "reduce",
});
const page = await context.newPage();
page.setDefaultTimeout(30000);
const errors: string[] = [];
const browserErrors: { message: string; at: number }[] = [];
const cancelledRequests: { url: string; at: number }[] = [];
page.on("pageerror", (error) => {
  const message = `${new URL(page.url()).pathname}: ${error.message}`;
  errors.push(message);
  browserErrors.push({ message, at: Date.now() });
});
mkdirSync(artifacts, { recursive: true });
if (ios)
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText === "cancelled")
      cancelledRequests.push({ url: request.url(), at: Date.now() });
  });
async function layout(name: string) {
  await page.waitForLoadState("networkidle");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    `${name}: page overflow`,
  );
  if (await page.locator(".capture-dialog:visible").count()) {
    assert.equal(
      await page
        .locator(".capture-dialog")
        .evaluate((el) => el.scrollWidth > el.clientWidth + 1),
      false,
      `${name}: dialog overflow`,
    );
  }
  await page.screenshot({ path: `${artifacts}/${name}.png`, fullPage: true });
}
const password = "Pilot-correct-password-1234";
async function login() {
  await page.goto(origin + "/login");
  if (ios) await page.waitForLoadState("networkidle");
  await page
    .getByLabel("Email", { exact: true })
    .fill("owner@pilot.example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(origin + "/");
  if (ios) await page.waitForLoadState("networkidle");
  if (ios) {
    assert.deepEqual(
      await page.evaluate(async () =>
        Promise.all(
          ["/api/health", "/api/notifications"].map(async (url) =>
            (await fetch(url)).status,
          ),
        ),
      ),
      [200, 200],
    );
    await page.waitForLoadState("networkidle");
  }
}
try {
  // A registration form loaded before closure must still be rejected server-side.
  await start(true);
  await page.goto(origin + "/register");
  await page.getByLabel("Your name", { exact: true }).fill("Uninvited owner");
  await page
    .getByLabel("Email", { exact: true })
    .fill("uninvited@example.test");
  await page.getByLabel("Organization name").fill("Uninvited workspace");
  await page.getByLabel("First station name").fill("Uninvited pump");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("checkbox").check();
  if (ios) await page.waitForLoadState("networkidle");
  await stop();
  await start();
  await page
    .getByRole("button", { name: "Create workspace", exact: true })
    .click();
  await expect(page.locator(".notice.error")).toContainText(
    "Workspace creation is closed",
  );
  assert.equal(db.prepare("SELECT count(*) n FROM tenants").get()!.n, 1);
  await page.goto(origin + "/register");
  await page.waitForURL(origin + "/login");
  await expect(
    page.getByRole("link", { name: "Create workspace" }),
  ).toHaveCount(0);
  await new Promise<void>((resolve, reject) => {
    const check = spawn(
      process.execPath,
      ["scripts/check-production.mjs", origin],
      {
        env: { ...env, NODE_EXTRA_CA_CERTS: join(temporary, "tls.pem") },
        stdio: "pipe",
      },
    );
    check.on("error", reject);
    check.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error("Public production checks failed.")),
    );
  });
  const token = new URL(activation.url).searchParams.get("token")!;
  await page.goto(origin + "/activate?token=" + token);
  await page.getByLabel("New password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page
    .getByRole("button", { name: "Save password", exact: true })
    .click();
  await page.waitForURL(/\/login\?activated=1$/);
  if (ios) await page.waitForLoadState("networkidle");
  await login();
  const cookies = await context.cookies();
  const session = cookies.find((item) => item.name === "pump-session")!;
  assert.ok(session.secure && session.httpOnly && session.sameSite === "Lax");
  await page.goto(origin + "/readings");
  await page.getByRole("button", { name: "Add reading", exact: true }).click();
  const form = page.locator('form[data-ready="true"]').filter({
    has: page.locator('input[name="action"][value="station-reading"]'),
  });
  await form.locator(`[data-nozzle-choice="${nozzle}"]`).click();
  if (ios) {
    await expect(
      form.getByLabel("Observed at", { exact: false }),
    ).toHaveAttribute("step", "60");
    assert.ok(
      await form
        .getByLabel("Closing totalizer (L)")
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 16),
    );
  }
  await form.getByLabel("Closing totalizer (L)").fill("1001");
  if (ios) await layout("single-meter");
  await form.getByRole("button", { name: "Continue to payments" }).click();
  await form.getByLabel("Cash (₹)").fill(ios ? "40" : "90");
  if (ios) {
    await form.getByLabel("UPI (₹)").fill("25");
    await form.getByLabel("Card (₹)").fill("15");
    await form.getByLabel("Customer credit (₹)").fill("10");
    await form
      .getByLabel("Credit customer")
      .selectOption({ label: "iOS test fleet" });
    await expect(form.getByTestId("entered-payment-total")).toHaveText(
      "₹90.00",
    );
    await layout("single-payments");
  }
  await form.getByRole("button", { name: "Review reading" }).click();
  if (ios) await layout("single-confirm");
  await form.getByRole("button", { name: "Save reading", exact: true }).click();
  await expect(page.locator(".capture-dialog")).not.toBeVisible();
  if (ios) await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("button", { name: "Notifications, 1 unseen" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Open approvals" }).click();
  await expect(page.locator(".reading-approval-card form")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await page.getByLabel("Approval note").fill("Pilot cash checked");
  await page
    .getByRole("button", { name: "Approve variance", exact: true })
    .click();
  await expect(
    page.getByText("No pending reading approvals", { exact: true }),
  ).toBeVisible();
  if (ios) await page.waitForLoadState("networkidle");
  assert.equal(
    readState(owner.tenant).readings[0].approval?.status,
    "approved",
  );
  await page.screenshot({
    path: `${artifacts}/approvals.png`,
    fullPage: true,
  });
  if (ios) {
    await page.goto(origin + "/readings");
    await page
      .getByRole("button", { name: "Add reading", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Multiple nozzles", exact: true })
      .click();
    const batch = page.locator('form[data-ready="true"]').filter({
      has: page.locator('input[name="action"][value="station-readings"]'),
    });
    await batch
      .getByRole("button", { name: "Select all", exact: true })
      .click();
    await expect(batch.locator(".batch-reading-row")).toHaveCount(2);
    await expect(
      batch.locator(".batch-nozzle-choices .nozzle-art svg"),
    ).toHaveCount(2);
    await expect(
      batch.getByLabel("Observed at", { exact: true }),
    ).toHaveAttribute("step", "60");
    await batch
      .getByLabel("Petrol 1 · Closing totalizer (L)", { exact: true })
      .fill("1002");
    await batch
      .getByLabel("Petrol 2 · Closing totalizer (L)", { exact: true })
      .fill("2001");
    await layout("batch-meter");
    await batch.getByRole("button", { name: "Continue to payments" }).click();
    await batch.getByLabel("Cash (₹)").fill("100");
    await batch.getByLabel("UPI (₹)").fill("50");
    await batch.getByLabel("Card (₹)").fill("50");
    await expect(batch.getByTestId("entered-payment-total")).toHaveText(
      "₹200.00",
    );
    await layout("batch-payments");
    await batch
      .getByRole("button", { name: "Review readings", exact: true })
      .click();
    await layout("batch-confirm");
    await batch
      .getByRole("button", { name: "Save readings", exact: true })
      .click();
    await expect(page.locator(".capture-dialog")).not.toBeVisible();
    assert.equal(readState(owner.tenant).readings.length, 3);
    for (const route of [
      "/",
      "/readings",
      "/shifts",
      "/stock",
      "/deliveries",
      "/customers",
      "/fleet",
      "/finance",
      "/reports",
      "/analytics",
      "/approvals",
      "/notifications",
      "/settings",
      "/setup",
      "/ios",
    ]) {
      const response = await page.goto(origin + route);
      assert.equal(response?.status(), 200, route);
      await layout(route === "/" ? "overview" : route.slice(1));
    }
  }
  const before = String(db.prepare("SELECT state FROM tenants").get()!.state);
  if (ios) await page.goto("about:blank");
  if (ios) await page.waitForLoadState("networkidle");
  await stop();
  await start();
  await page.goto(origin + "/readings");
  await expect(page.locator("[data-reading-id]")).toHaveCount(ios ? 3 : 1);
  assert.equal(
    String(db.prepare("SELECT state FROM tenants").get()!.state),
    before,
  );
  const backup = join(temporary, "backup.sqlite"),
    restored = join(temporary, "restored.sqlite");
  execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/backup.ts", backup],
    { env, stdio: "pipe" },
  );
  if (ios) await page.goto("about:blank");
  if (ios) await page.waitForLoadState("networkidle");
  await stop();
  copyFileSync(backup, restored);
  execFileSync(
    process.execPath,
    ["scripts/invalidate-restored-sessions.mjs", restored],
    { env, stdio: "pipe" },
  );
  await start(false, restored);
  await page.goto(origin + "/readings");
  await page.waitForURL(origin + "/login");
  await login();
  await page.goto(origin + "/readings");
  await expect(page.locator("[data-reading-id]")).toHaveCount(ios ? 3 : 1);
  await expect(
    page.locator("[data-reading-id]").filter({ hasText: "Variance approved" }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Notifications, 0 unseen" }),
  ).toBeVisible();
  // WebKit surfaces navigation-cancelled fetches as access-control page errors.
  // Exclude only errors paired with that exact request's explicit cancellation.
  // Hydration errors, real CORS failures and other script errors still fail.
  const scriptErrors = ios
    ? browserErrors
        .filter(
          (error) =>
            !(
              error.message.endsWith("due to access control checks.") &&
              cancelledRequests.some((request) => {
                const url = new URL(request.url);
                return (
                  Math.abs(error.at - request.at) < 1000 &&
                  error.message.includes(url.host + url.pathname + url.search)
                );
              })
            ),
        )
        .map((error) => error.message)
    : errors;
  assert.deepEqual(scriptErrors, []);
  writeFileSync(
    `${artifacts}/validation.json`,
    JSON.stringify(
      {
        passed: true,
        httpsProxy: true,
        secureCookies: true,
        closedRegistrationServerGuard: true,
        ownerActivation: true,
        realReadingAndApproval: true,
        restartPersistence: true,
        backupRestore: true,
        restoredSessionsRevoked: true,
        actualEC2Deployment: false,
        ...(ios
          ? {
              browser: "WebKit",
              profile: "iPhone 13",
              physicalDevice: false,
              fourPaymentChannels: true,
              batchReadings: true,
              responsiveRoutes: 15,
              cancelledNavigationRequests:
                browserErrors.length - scriptErrors.length,
            }
          : {}),
      },
      null,
      2,
    ),
  );
  console.log(
    "Production smoke passed: HTTPS proxy, secure cookies, closed registration including stale forms, owner activation, real meter posting and approval, restart persistence, verified backup restore and session revocation.",
  );
} catch (error) {
  await page
    .screenshot({ path: `${artifacts}/failure.png`, fullPage: true })
    .catch(() => {});
  // Server logs are intentionally omitted; URLs can contain one-time activation tokens.
  console.error(
    "Production smoke failed; screenshot saved. Startup log bytes:",
    logs.length,
  );
  throw error;
} finally {
  await stop();
  await browser.close();
  await new Promise<void>((resolve) => proxy.close(() => resolve()));
  db.close();
  rmSync(temporary, { recursive: true, force: true });
}

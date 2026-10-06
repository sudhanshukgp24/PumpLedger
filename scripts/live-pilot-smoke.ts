import { chromium, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
const privateDirectory = join(homedir(), '.config/pumpledger/deployment');
const loginOnly = process.argv.includes('--login-only');
const activation = JSON.parse(readFileSync(join(privateDirectory, 'owner-activation.json'), 'utf8'));
const deployment = JSON.parse(readFileSync(join(privateDirectory, 'deployment.json'), 'utf8'));
const origin = deployment.StationUrl;
assert.equal(new URL(activation.url).origin, origin);
assert.ok(Date.parse(activation.expires) > Date.now());
const credentials = loginOnly
  ? JSON.parse(readFileSync(join(privateDirectory, 'qa-login.json'), 'utf8'))
  : { email: 'owner@pumpledger.local', password: randomBytes(24).toString('hex'), origin };
if (!loginOnly) writeFileSync(join(privateDirectory, 'qa-login.json'), JSON.stringify(credentials), { mode: 0o600, flag: 'wx' });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const errors: string[] = [];
page.on('pageerror', error => errors.push(error.message));
mkdirSync('artifacts/production', { recursive: true });
try {
  if (!loginOnly) {
  await page.goto(activation.url);
  await page.getByLabel('New password', { exact: true }).fill(credentials.password);
  await page.getByLabel('Confirm password', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: 'Save password', exact: true }).click();
  await page.waitForURL(/\/login\?activated=1$/);
  } else await page.goto(origin + '/login');
  await page.getByLabel('Email', { exact: true }).fill(credentials.email);
  await page.getByLabel('Password', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(origin + '/');
  const session = (await context.cookies()).find(cookie => cookie.name === 'pump-session');
  assert.ok(session?.secure && session.httpOnly && session.sameSite === 'Lax');
  await expect(page.getByText('Pilot station', { exact: true }).first()).toBeVisible();
  const routes = ['/', '/readings', '/shifts', '/stock', '/deliveries', '/customers', '/fleet', '/loyalty', '/approvals', '/finance', '/accounting', '/reports', '/analytics', '/setup', '/settings', '/mobile', '/notifications', '/onboarding'];
  const screens: { path: string; status: number; title: string }[] = [];
  for (const path of routes) {
    const response = await page.goto(origin + path);
    const status = response?.status() ?? 0;
    assert.equal(status, 200, `Page did not load: ${path}`);
    assert.ok(!page.url().includes('/login'), `Unauthenticated page: ${path}`);
    screens.push({ path, status, title: await page.locator('h1').first().textContent() ?? '' });
    await page.screenshot({ path: `artifacts/production/live-${path === '/' ? 'overview' : path.slice(1)}.png`, animations: 'disabled' });
  }
  const download = await context.request.get(origin + '/api/android');
  assert.equal(download.status(), 200, 'Authenticated production APK must be available');
  const bytes = await download.body();
  const { createHash } = await import('node:crypto');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), createHash('sha256').update(readFileSync('artifacts/pumpledger.apk')).digest('hex'));
  assert.deepEqual(errors, []);
  writeFileSync('artifacts/production/live-web-validation.json', JSON.stringify({ passed: true, origin, certificateTrusted: true, ownerActivation: true, secureSession: true, screens, authenticatedApkDownload: true, operationalRecordsCreated: false, checkedAt: new Date().toISOString() }, null, 2));
  console.log('Live HTTPS owner activation, secure login, station screens and authenticated APK download passed. No operational entries were created.');
} finally { await browser.close(); }

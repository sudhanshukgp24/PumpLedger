import { chromium, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
const qa = JSON.parse(readFileSync(join(homedir(), '.config/pumpledger/deployment/qa-login.json'), 'utf8'));
const browser = await chromium.launch();
const page = await browser.newPage();
try {
  await page.goto(qa.origin + '/login');
  await page.getByLabel('Email', { exact: true }).fill(qa.email);
  await page.getByLabel('Password', { exact: true }).fill(qa.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(qa.origin + '/');
  await page.goto(qa.origin + '/settings');
  // Discard this new random password; the friend receives a fresh activation link instead.
  await page.locator('input[name="password"]').fill(randomBytes(32).toString('hex'));
  await page.getByRole('button', { name: 'Update password', exact: true }).click();
  await page.waitForURL(/\/login(?:\?|$)/);
  await page.getByLabel('Email', { exact: true }).fill(qa.email);
  await page.getByLabel('Password', { exact: true }).fill(qa.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  console.log('Temporary QA password invalidated and sessions revoked. Ready for a fresh private owner activation link.');
} finally { await browser.close(); }

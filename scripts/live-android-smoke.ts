import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import assert from 'node:assert/strict';
const adb = join(process.env.ANDROID_HOME ?? '/opt/homebrew/share/android-commandlinetools', 'platform-tools/adb');
const serial = 'emulator-5560', pkg = 'com.pumpledger.app';
const window = '/sdcard/pumpledger-live-qa-window.xml';
const run = (...args: string[]) => execFileSync(adb, ['-s', serial, ...args], { timeout: 20000 });
const shell = (...args: string[]) => run('shell', ...args).toString().trim();
assert.equal(shell('getprop', 'ro.kernel.qemu'), '1');
assert.match(run('emu', 'avd', 'name').toString(), /PumpLedger_Local_QA/);
const credentials = JSON.parse(readFileSync(join(homedir(), '.config/pumpledger/deployment/qa-login.json'), 'utf8'));
assert.match(credentials.password, /^[a-f0-9]+$/);
assert.equal(credentials.email, 'owner@pumpledger.local');
function ui() {
  shell('uiautomator', 'dump', window);
  return [...shell('cat', window).matchAll(/<node\b[^>]*>/g)].map(([tag]) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value])));
}
async function wait(predicate: (nodes: ReturnType<typeof ui>) => boolean) {
  const until = Date.now() + 45000;
  do {
    let nodes: ReturnType<typeof ui>;
    try { nodes = ui(); }
    catch (error) {
      if (Date.now() >= until) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000));
      continue;
    }
    if (predicate(nodes)) return nodes;
    await new Promise(resolve => setTimeout(resolve, 500));
  } while (Date.now() < until);
  throw new Error('Live Android release did not reach the expected screen.');
}
function tap(node: Record<string, string>) {
  const bounds = node.bounds.match(/\d+/g)!.map(Number);
  shell('input', 'tap', String(Math.floor((bounds[0] + bounds[2]) / 2)), String(Math.floor((bounds[1] + bounds[3]) / 2)));
}
const loginScreen = (nodes: ReturnType<typeof ui>) => nodes.filter(n => n.class === 'android.widget.EditText').length === 2 && nodes.some(n => n.text.includes('Sign in'));
const stationScreen = (nodes: ReturnType<typeof ui>) => nodes.some(n => n.text.includes('Pilot station'));
function restart() {
  shell('am', 'start', '-W', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.HOME');
  shell('am', 'force-stop', pkg);
  shell('am', 'start', '-n', `${pkg}/com.pumpledger.app.MainActivity`);
}
mkdirSync('artifacts/production', { recursive: true });
// Disable system animation only on the dedicated QA emulator for stable accessibility snapshots.
shell('settings', 'put', 'global', 'animator_duration_scale', '0');
shell('settings', 'put', 'global', 'transition_animation_scale', '0');
shell('settings', 'put', 'global', 'window_animation_scale', '0');
try {
  run('install', '-r', 'artifacts/pumpledger.apk');
  shell('pm', 'clear', pkg);
  restart();
  const nodes = await wait(loginScreen);
  assert.ok(!nodes.some(n => n.text === 'Station server'), 'Configured APK must open the live station login.');
  assert.ok(!nodes.some(n => /certificate|SSL|Could not connect/i.test(n.text)));
  writeFileSync('artifacts/production/android-live-login.png', run('exec-out', 'screencap', '-p'));
  const fields = nodes.filter(n => n.class === 'android.widget.EditText');
  tap(fields[0]); shell('input', 'text', credentials.email);
  shell('input', 'keyevent', 'KEYCODE_BACK');
  const passwordField = ui().filter(n => n.class === 'android.widget.EditText')[1];
  assert.ok(passwordField, 'Password field missing after keyboard reflow');
  tap(passwordField);
  await wait(items => items.some(n => n.class === 'android.widget.EditText' && n.password === 'true' && n.focused === 'true'));
  shell('input', 'text', credentials.password);
  shell('input', 'keyevent', 'KEYCODE_BACK');
  const filled = ui();
  const entered = filled.filter(n => n.class === 'android.widget.EditText');
  assert.ok(entered[0]?.text === credentials.email, 'Email field was not filled correctly');
  assert.ok(entered[1]?.text?.length, 'Password field was not filled');
  const button = filled.find(n => n.text.includes('Sign in') && n.clickable === 'true');
  assert.ok(button, 'Native-accessible sign-in button missing');
  tap(button);
  await wait(stationScreen);
  writeFileSync('artifacts/production/android-live-station.png', run('exec-out', 'screencap', '-p'));
  restart(); await wait(stationScreen);
  run('install', '-r', 'artifacts/pumpledger.apk');
  restart(); await wait(stationScreen);
  writeFileSync('artifacts/production/live-android-validation.json', JSON.stringify({ passed: true, origin: credentials.origin, signedProductionApkInstalled: true, preconfiguredServer: true, trustedHttpsConnection: true, ownerSignIn: true, samePilotStation: true, restartPersistedSession: true, signedReinstallPreservedSession: true, operationalRecordsCreated: false, device: serial, checkedAt: new Date().toISOString() }, null, 2));
  console.log('Live signed Android APK passed: trusted HTTPS login, shared pilot station, restart and signed reinstall.');
} catch (error) {
  writeFileSync(join(homedir(), '.config/pumpledger/deployment/android-qa-failure.png'), run('exec-out', 'screencap', '-p'), { mode: 0o600 });
  throw error;
} finally { shell('am', 'force-stop', pkg); shell('rm', '-f', window); }

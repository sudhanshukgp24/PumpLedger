import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const adb = join(
  process.env.ANDROID_HOME ?? "/opt/homebrew/share/android-commandlinetools",
  "platform-tools/adb",
);
const serial = "emulator-5560",
  pkg = "com.pumpledger.app";
const window = "/sdcard/pumpledger-production-qa-window.xml";
const run = (...args: string[]) =>
  execFileSync(adb, ["-s", serial, ...args], { timeout: 20000 });
const shell = (...args: string[]) =>
  run("shell", ...args)
    .toString()
    .trim();
assert.equal(shell("getprop", "ro.kernel.qemu"), "1");
assert.match(run("emu", "avd", "name").toString(), /PumpLedger_Local_QA/);
mkdirSync("artifacts/production", { recursive: true });

function ui() {
  shell("uiautomator", "dump", window);
  return [...shell("cat", window).matchAll(/<node\b[^>]*>/g)].map(([tag]) =>
    Object.fromEntries(
      [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [
        key,
        value,
      ]),
    ),
  );
}
async function wait(predicate: (nodes: ReturnType<typeof ui>) => boolean) {
  const until = Date.now() + 30000;
  do {
    const nodes = ui();
    if (predicate(nodes)) return nodes;
    await new Promise((resolve) => setTimeout(resolve, 300));
  } while (Date.now() < until);
  throw new Error("Native release screen did not reach the expected state.");
}
async function tap(predicate: (node: Record<string, string>) => boolean) {
  const nodes = await wait((items) => items.some(predicate));
  const bounds = nodes.find(predicate)!.bounds.match(/\d+/g)!.map(Number);
  shell(
    "input",
    "tap",
    String(Math.floor((bounds[0] + bounds[2]) / 2)),
    String(Math.floor((bounds[1] + bounds[3]) / 2)),
  );
}
const title = (nodes: ReturnType<typeof ui>) =>
  nodes.some(
    (n) =>
      n["resource-id"] === "android:id/alertTitle" &&
      n.text === "Station server",
  );
const field = (nodes: ReturnType<typeof ui>) =>
  nodes.find((n) => n.class === "android.widget.EditText");
async function fill(value: string) {
  await tap((n) => n.class === "android.widget.EditText");
  // The two test origins contain no shell metacharacters or credentials.
  shell("input", "text", value);
  shell("input", "keyevent", "KEYCODE_BACK");
}
function restart() {
  shell("am", "force-stop", pkg);
  shell("am", "start", "-n", `${pkg}/com.pumpledger.app.MainActivity`);
}
try {
  run("install", "-r", "artifacts/pumpledger.apk");
  shell("pm", "clear", pkg);
  restart();
  assert.equal(field(await wait(title))!.text, "");
  writeFileSync(
    "artifacts/production/android-first-launch.png",
    run("exec-out", "screencap", "-p"),
  );
  await fill("http://10.0.2.2:3002");
  await tap((n) => n["resource-id"] === "android:id/button1");
  restart();
  assert.equal(
    field(await wait(title))!.text,
    "",
    "Plain HTTP must not persist as a station server",
  );
  const origin = "https://127.0.0.1:3443";
  await fill(origin);
  await tap((n) => n["resource-id"] === "android:id/button1");
  await wait((nodes) => !title(nodes));
  restart();
  await tap((n) => n.text === "Server" && n.class === "android.widget.Button");
  assert.equal(field(await wait(title))!.text, origin);
  await tap((n) => n["resource-id"] === "android:id/button2");
  run("install", "-r", "artifacts/pumpledger.apk");
  restart();
  await tap((n) => n.text === "Server" && n.class === "android.widget.Button");
  assert.equal(field(await wait(title))!.text, origin);
  writeFileSync(
    "artifacts/production/android-production-install-validation.json",
    JSON.stringify(
      {
        passed: true,
        signedReleaseInstalled: true,
        firstLaunchServerPrompt: true,
        httpRejected: true,
        httpsOriginPersisted: true,
        reinstallPreservedConfiguration: true,
        backendConnectionTested: false,
        device: serial,
      },
      null,
      2,
    ),
  );
  console.log(
    "Signed production APK installation passed: first-launch Server screen, HTTP rejection, HTTPS persistence and signed reinstallation. No live backend connection is claimed.",
  );
} catch (error) {
  writeFileSync(
    "artifacts/production/android-production-install-failure.png",
    run("exec-out", "screencap", "-p"),
  );
  throw error;
} finally {
  shell("am", "force-stop", pkg);
  shell("rm", "-f", window);
}

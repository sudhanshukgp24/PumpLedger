import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  rmSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";

const temporary = mkdtempSync(join(tmpdir(), "pump-release-qa-"));
const java =
  process.env.JAVA_HOME ??
  "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home";
const sdk =
  process.env.ANDROID_HOME ?? "/opt/homebrew/share/android-commandlinetools";
const tools = join(sdk, "build-tools/36.0.0");
const password = randomBytes(24).toString("hex");
const apk = join(temporary, "qa-release.apk");
const env = {
  ...process.env,
  JAVA_HOME: java,
  ANDROID_HOME: sdk,
  PUMP_PUBLIC_URL: "https://pump.example.test",
  PUMP_ANDROID_KEYSTORE: join(temporary, "qa-signing.jks"),
  PUMP_ANDROID_STORE_PASSWORD: password,
  PUMP_ANDROID_KEY_ALIAS: "qa-only",
  PUMP_ANDROID_KEY_PASSWORD: password,
  PUMP_ANDROID_OUTPUT: apk,
};
try {
  execFileSync(
    join(java, "bin/keytool"),
    [
      "-genkeypair",
      "-keystore",
      env.PUMP_ANDROID_KEYSTORE,
      "-storepass:env",
      "PUMP_ANDROID_STORE_PASSWORD",
      "-keypass:env",
      "PUMP_ANDROID_KEY_PASSWORD",
      "-alias",
      "qa-only",
      "-keyalg",
      "RSA",
      "-keysize",
      "2048",
      "-validity",
      "2",
      "-dname",
      "CN=Temporary QA, O=PumpLedger Test",
      "-storetype",
      "JKS",
      "-noprompt",
    ],
    { env, stdio: "pipe" },
  );
  execFileSync(process.execPath, ["scripts/android-build.mjs", "--release"], {
    env,
    stdio: "inherit",
  });
  const signing = execFileSync(
    join(tools, "apksigner"),
    ["verify", "--verbose", apk],
    { env, encoding: "utf8" },
  );
  assert.match(signing, /Verified using v2 scheme .*: true/);
  const badging = execFileSync(join(tools, "aapt"), ["dump", "badging", apk], {
    env,
    encoding: "utf8",
  });
  assert.match(badging, /package: name='com.pumpledger.app'/);
  assert.ok(!badging.includes("application-debuggable"));
  const manifest = execFileSync(
    join(tools, "aapt"),
    ["dump", "xmltree", apk, "AndroidManifest.xml"],
    { env, encoding: "utf8" },
  );
  assert.match(manifest, /usesCleartextTraffic.*=\(type 0x12\)0x0/);
  mkdirSync("artifacts/production", { recursive: true });
  writeFileSync(
    "artifacts/production/android-release-validation.json",
    JSON.stringify(
      {
        passed: true,
        releaseLint: true,
        signatureV2: true,
        package: "com.pumpledger.app",
        debuggable: false,
        cleartextTraffic: false,
        sha256: createHash("sha256").update(readFileSync(apk)).digest("hex"),
        signing: "Temporary QA key; not for distribution",
        productionDomain: false,
      },
      null,
      2,
    ),
  );
  console.log(
    "Android release validation passed: signed APK, release lint, production package, debugging disabled, HTTPS only. QA key and APK are removed.",
  );
} finally {
  // Remove only the owned temporary QA key and APK, including Gradle's QA-signed copy.
  const buildCopy = "android/app/build/outputs/apk/release/app-release.apk";
  if (
    existsSync(apk) &&
    existsSync(buildCopy) &&
    readFileSync(apk).equals(readFileSync(buildCopy))
  )
    rmSync(buildCopy);
  rmSync(temporary, { recursive: true, force: true });
}

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  chmodSync,
  lstatSync,
} from "node:fs";
import { join, resolve, dirname } from "node:path";
import { homedir } from "node:os";
import { randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";

process.umask(0o077);
const privateDirectory = join(homedir(), ".config/pumpledger/android-release");
const configuration = resolve(
  process.env.PUMP_ANDROID_SIGNING_CONFIG ??
    join(privateDirectory, "signing.json"),
);
const java =
  process.env.JAVA_HOME ??
  "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home";
const sdk =
  process.env.ANDROID_HOME ?? "/opt/homebrew/share/android-commandlinetools";
const tools = join(sdk, "build-tools/36.0.0");
const configureServer = process.argv.includes("--configure-server");
const gradle = readFileSync("android/app/build.gradle", "utf8");
const versionCode = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);
const version = gradle.match(/versionName\s+'([^']+)'/)?.[1];
assert.ok(versionCode && version, "Missing Android release version");
if (!configureServer && !process.env.PUMP_PUBLIC_URL)
  throw new Error(
    "Supply PUMP_PUBLIC_URL, or --configure-server for the existing first-launch Server screen.",
  );
if (!existsSync(configuration)) {
  if (!process.argv.includes("--create-signing-key"))
    throw new Error(
      "Private signing configuration missing. Use --create-signing-key for the first production release only.",
    );
  mkdirSync(dirname(configuration), { recursive: true, mode: 0o700 });
  const keystore = join(dirname(configuration), "pumpledger-release.jks");
  if (existsSync(keystore))
    throw new Error(
      "A signing key already exists. Restore its original configuration; never replace an installed app's key.",
    );
  const password = randomBytes(32).toString("base64url");
  execFileSync(
    join(java, "bin/keytool"),
    [
      "-genkeypair",
      "-keystore",
      keystore,
      "-storepass:env",
      "PUMP_ANDROID_STORE_PASSWORD",
      "-keypass:env",
      "PUMP_ANDROID_STORE_PASSWORD",
      "-alias",
      "pumpledger-release",
      "-keyalg",
      "RSA",
      "-keysize",
      "3072",
      "-validity",
      "10000",
      "-dname",
      "CN=PumpLedger Android Release",
      "-storetype",
      "JKS",
      "-noprompt",
    ],
    {
      env: {
        ...process.env,
        JAVA_HOME: java,
        PUMP_ANDROID_STORE_PASSWORD: password,
      },
      stdio: "pipe",
    },
  );
  chmodSync(keystore, 0o600);
  writeFileSync(
    configuration,
    JSON.stringify(
      {
        keystore,
        storePassword: password,
        keyPassword: password,
        alias: "pumpledger-release",
        createdAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    { mode: 0o600, flag: "wx" },
  );
}
if (
  lstatSync(configuration).isSymbolicLink() ||
  lstatSync(configuration).mode & 0o077
)
  throw new Error(
    "Signing configuration must be a private mode-600 regular file.",
  );
const signing = JSON.parse(readFileSync(configuration, "utf8"));
if (
  !existsSync(signing.keystore) ||
  lstatSync(signing.keystore).isSymbolicLink() ||
  lstatSync(signing.keystore).mode & 0o077
)
  throw new Error("The permanent keystore is missing or not private.");
const apk = resolve(
  process.env.PUMP_ANDROID_OUTPUT ?? "artifacts/pumpledger.apk",
);
const env = {
  ...process.env,
  JAVA_HOME: java,
  ANDROID_HOME: sdk,
  PUMP_ANDROID_KEYSTORE: signing.keystore,
  PUMP_ANDROID_STORE_PASSWORD: signing.storePassword,
  PUMP_ANDROID_KEY_PASSWORD: signing.keyPassword,
  PUMP_ANDROID_KEY_ALIAS: signing.alias,
  PUMP_ANDROID_OUTPUT: apk,
};
execFileSync(
  process.execPath,
  [
    "scripts/android-build.mjs",
    "--release",
    ...(configureServer ? ["--configure-server"] : []),
  ],
  { env, stdio: "inherit" },
);
const verified = execFileSync(
  join(tools, "apksigner"),
  ["verify", "--verbose", "--print-certs", apk],
  { env, encoding: "utf8" },
);
assert.match(verified, /Verified using v2 scheme .*: true/);
const fingerprint = verified.match(
  /Signer #1 certificate SHA-256 digest: ([a-f0-9]+)/i,
)?.[1];
assert.ok(fingerprint, "Missing signing certificate fingerprint");
if (signing.certificateSha256)
  assert.equal(
    fingerprint,
    signing.certificateSha256,
    "Production signing key changed",
  );
const badging = execFileSync(join(tools, "aapt"), ["dump", "badging", apk], {
  env,
  encoding: "utf8",
});
assert.ok(badging.includes(`package: name='com.pumpledger.app' versionCode='${versionCode}' versionName='${version}'`));
assert.ok(!badging.includes("application-debuggable"));
const manifest = execFileSync(
  join(tools, "aapt"),
  ["dump", "xmltree", apk, "AndroidManifest.xml"],
  { env, encoding: "utf8" },
);
assert.match(manifest, /usesCleartextTraffic.*=\(type 0x12\)0x0/);
if (!signing.certificateSha256)
  writeFileSync(
    configuration,
    JSON.stringify({ ...signing, certificateSha256: fingerprint }, null, 2),
    { mode: 0o600 },
  );
const sha256 = createHash("sha256").update(readFileSync(apk)).digest("hex");
writeFileSync(apk + ".sha256", `${sha256}  ${apk.split("/").at(-1)}\n`, {
  mode: 0o644,
});
chmodSync(apk, 0o644);
mkdirSync("artifacts/production", { recursive: true });
writeFileSync(
  "artifacts/production/production-apk.json",
  JSON.stringify(
    {
      builtAt: new Date().toISOString(),
      apk: apk.split("/").at(-1),
      package: "com.pumpledger.app",
      version,
      versionCode,
      permanentSigning: true,
      certificateSha256: fingerprint,
      sha256,
      releaseLint: true,
      signatureV2: true,
      debuggable: false,
      cleartextTraffic: false,
      serverConfiguration: configureServer
        ? "HTTPS server entered on first launch"
        : new URL(process.env.PUMP_PUBLIC_URL).origin,
      backendConnectionVerified: false,
    },
    null,
    2,
  ),
);
console.log("Verified signed production APK: " + apk);
console.log(
  "Permanent signing configuration retained privately: " + configuration,
);
console.log(
  configureServer
    ? "First launch uses the existing Server screen. An operational HTTPS backend is required."
    : "Configured HTTPS origin: " + new URL(process.env.PUMP_PUBLIC_URL).origin,
);

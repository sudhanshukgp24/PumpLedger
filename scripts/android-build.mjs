import { existsSync, copyFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
const release = process.argv.includes("--release");
const configureServer = process.argv.includes("--configure-server");
if (configureServer && !release)
  throw new Error("Server-on-first-launch is a release option.");
if (release && !configureServer) {
  const url = new URL(process.env.PUMP_PUBLIC_URL ?? "");
  if (
    url.protocol !== "https:" ||
    !url.hostname.includes(".") ||
    url.pathname !== "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.port && url.port !== "443")
  )
    throw new Error("Set PUMP_PUBLIC_URL to the HTTPS production origin.");
}
if (release) {
  for (const key of [
    "PUMP_ANDROID_KEYSTORE",
    "PUMP_ANDROID_STORE_PASSWORD",
    "PUMP_ANDROID_KEY_ALIAS",
    "PUMP_ANDROID_KEY_PASSWORD",
  ])
    if (!process.env[key])
      throw new Error(`Missing release signing setting: ${key}`);
  if (!existsSync(process.env.PUMP_ANDROID_KEYSTORE))
    throw new Error("Release keystore not found.");
}
const javaHome =
  process.env.JAVA_HOME ??
  (existsSync("/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home")
    ? "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home"
    : undefined);
const sdkHome =
  process.env.ANDROID_HOME ??
  (existsSync("/opt/homebrew/share/android-commandlinetools")
    ? "/opt/homebrew/share/android-commandlinetools"
    : join(process.env.HOME ?? "", "Library/Android/sdk"));
if (!javaHome || !existsSync(sdkHome)) {
  console.error(
    "Set JAVA_HOME to JDK 17 and ANDROID_HOME to your Android SDK before building.",
  );
  process.exit(1);
}
execFileSync(
  process.platform === "win32" ? "android/gradlew.bat" : "android/gradlew",
  [
    "-p",
    "android",
    release ? "assembleRelease" : "assembleDebug",
    release ? "lintRelease" : "lintDebug",
    "--console=plain",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      ...(release
        ? {
            PUMP_ANDROID_KEYSTORE: resolve(process.env.PUMP_ANDROID_KEYSTORE),
            PUMP_PUBLIC_URL: configureServer
              ? ""
              : new URL(process.env.PUMP_PUBLIC_URL).origin,
          }
        : {}),
      JAVA_HOME: javaHome,
      ANDROID_HOME: sdkHome,
    },
  },
);
const output = release
  ? (process.env.PUMP_ANDROID_OUTPUT ?? "artifacts/pumpledger.apk")
  : "artifacts/pumpledger-local.apk";
mkdirSync(resolve(output, ".."), { recursive: true });
copyFileSync(
  release
    ? "android/app/build/outputs/apk/release/app-release.apk"
    : "android/app/build/outputs/apk/debug/app-debug.apk",
  output,
);
console.log("Android APK: " + resolve(output));
if (process.argv.includes("--install"))
  execFileSync(
    join(
      sdkHome,
      "platform-tools",
      process.platform === "win32" ? "adb.exe" : "adb",
    ),
    ["install", "-r", output],
    { stdio: "inherit" },
  );

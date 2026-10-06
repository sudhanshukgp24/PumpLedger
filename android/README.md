# Android local client

The APK shares the web application and database through a native WebView. Keep the backend running. Android 10+ and an updated Android System WebView are required.

```sh
npm run dev:lan
npm run android:build
npm run android:install
```

Build requires JDK 17 and Android SDK platform 36/build tools. The build script detects the existing Homebrew SDK/JDK or uses `JAVA_HOME` and `ANDROID_HOME`. Install uses the SDK's `adb`; choose one connected device when using the install command.

The debug package is `com.pumpledger.app.local`. Install `artifacts/pumpledger-local.apk`, or download it from the web application's `/mobile` page. Select **Server** in the Android toolbar:

- Android emulator: `http://10.0.2.2:3002`.
- Physical phone: computer LAN address shown on `/mobile`, for example `http://192.168.0.113:3002`. Both devices must share the network.

Local HTTP is allowed only in the debug build. Release builds require HTTPS and a signing configuration before distribution. There is no JavaScript/native bridge. Same-origin pages remain in the app; external HTTPS links open in a browser. Photo inputs offer camera/gallery. Downloads use authenticated same-origin requests. This is a connected client; numeric offline captures can queue after the application is loaded, but there is no fully cached offline shell.

## Production release

Follow the [EC2 pilot deployment guide](../docs/production-pilot.md) for the final HTTPS domain, permanent release signing key and authenticated APK delivery. `npm run android:release` requires `PUMP_PUBLIC_URL`, `PUMP_ANDROID_KEYSTORE`, `PUMP_ANDROID_STORE_PASSWORD`, `PUMP_ANDROID_KEY_ALIAS` and `PUMP_ANDROID_KEY_PASSWORD`. The resulting package is `com.pumpledger.app`; its default backend is compiled from the configured HTTPS origin. Debugging and cleartext traffic are disabled.

The permanently signed **0.3.3 / version code 6** APK is `artifacts/pumpledger.apk`. This build opens `https://52.77.43.35` automatically. The app contains no demo records or embedded passwords. It shares the station workspace with the web client. The Server toolbar action remains available for a later approved backend change.

For this project's permanent signing configuration, use `npm run android:production -- --configure-server` to rebuild with first-launch configuration, or `PUMP_PUBLIC_URL=https://YOUR_DOMAIN npm run android:production` to embed the deployed origin. The initial signing key was generated once and retained in `~/.config/pumpledger/android-release/`, outside this repository, with private file permissions. Keep a secure backup of that entire private directory. The builder verifies that subsequent releases use the same certificate. No signing password is printed. [Android signing guidance](https://developer.android.com/studio/publish/app-signing).

`npm run test:android-release` builds and checks an APK with an owned temporary QA key. It verifies release lint, APK signature, package identity and manifest restrictions, then removes the QA key and APK. This does not produce a distributable production app or replace real-phone verification.

## Runtime regression

Start the dedicated `PumpLedger_Local_QA` emulator on port 5560. On this computer the installed SDK is `/opt/homebrew/share/android-commandlinetools`:

```sh
/opt/homebrew/share/android-commandlinetools/emulator/emulator -avd PumpLedger_Local_QA -port 5560 -no-audio -no-snapshot
```

Wait for Android to finish booting, then:

```sh
PUMP_ANDROID_SERIAL=emulator-5560 npm run test:android
```

The suite installs the debug APK and uses an isolated temporary database/server on port 3102. It tests login, pump persistence, independent employee assignments/completion, operator restrictions, manager reading/payment posting, photo transport/access, repeated nozzle references and sales/accounting reports. It does not reset the operational database. Camera/gallery interaction and physical-device downloads need a device pilot.

Official implementation references: [Android WebView](https://developer.android.com/develop/ui/views/layout/webapps/webview), [Android Gradle plugin](https://developer.android.com/build/releases/agp-8-13-0-release-notes), [Playwright Android testing](https://playwright.dev/docs/api/class-android).

Production cookie persistence is flushed when the app backgrounds and closes, including client-side navigation after sign-in. `scripts/live-android-smoke.ts` validates HTTPS login, background/process restart and signed reinstall on the dedicated QA emulator. Cookie persistence follows the [Android CookieManager API](https://developer.android.com/reference/android/webkit/CookieManager#flush()).

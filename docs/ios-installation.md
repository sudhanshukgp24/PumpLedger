# iPhone and iPad installation

Pilot install page: https://52.77.43.35/ios

Open the link in Safari, tap Share, then Add to Home Screen. Leave **Open as Web App** enabled when shown, and tap Add. Launch PumpLedger from the Home Screen and sign in with the existing station account. Complete an unused account activation link separately before sign-in; adding the app does not activate an account.

The installed app uses the live EC2 backend and existing permissions, readings, approvals, evidence and reports. Installation uses a standalone web manifest and a branded Apple touch icon. It requires an internet connection; it does not provide an offline application shell or background push notifications. This release is a Home Screen web app, not a signed native IPA or TestFlight release.

[Apple installation instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios), [WebKit Home Screen application behavior](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

## Automated validation

```sh
npx playwright install webkit
PUMP_BUILD_DIR=.next-build npm run production:build
npm run test:ios
npm run test:ios:live
```

`test:ios` uses WebKit with an iPhone 13 device profile and an isolated temporary production database over a local HTTPS proxy. It verifies activation, secure cookies, single-nozzle readings, four payment fields and their total, customer credit, mismatch notification and owner approval, multiple-nozzle entry, minute-only observation time, shared payments, operational pages, persistence after a server restart and verified backup restoration. It never reads or changes the pilot database.

`test:ios:live` uses trusted HTTPS with WebKit and iPhone SE, iPhone 13 and iPad Mini profiles. It checks installation metadata, icon sizes, public installation/sign-in/mobile/welcome layouts, launch authentication and unauthenticated endpoint protection. It performs no station writes, submits no password and does not consume owner activation links. Evidence is stored in `artifacts/ios/`.

Browser emulation does not test Safari's native Share sheet, actual Home Screen installation, on-device cookie persistence, keyboard layout, camera permissions or background/foreground behavior. Those checks require a physical device. [Playwright device emulation](https://playwright.dev/docs/emulation).

## Physical-device acceptance

1. Install through Safari over mobile data using the steps above. Confirm the PumpLedger icon and launch without Safari's address bar.
2. Sign in, leave the app, then launch it again. The existing session should remain usable within its eight-hour lifetime. Signing out must require sign-in on next launch.
3. Open a reading without saving. Verify nozzle selection, closing totalizer, the minute-only observation control, numeric keyboard, all four payment fields, photo attachment and reachable actions. Close the capture without posting test transactions into the pilot station.
4. For the first real station reading, reconcile meter sales and collections. Verify any actual variance appears in the owner's Approvals inbox and notifications. Seen status must not approve a reading.
5. Check reports and evidence viewing. Disconnect briefly while entering a draft, reconnect and verify the draft is retained without a duplicate submission. Startup requires connectivity.

Native TestFlight/App Store distribution needs full Xcode, an Apple Developer membership, signing/provisioning access and an App Store Connect app record. None are configured for this repository at this release.

## Deployed validation — 6 October 2026

The live EC2 release passed trusted HTTPS, standalone manifest/launcher icons, protected reading access and 12 public screens across iPhone SE, iPhone 13 and iPad Mini using WebKit. Sign-in/installation links were clicked, and the tablet station photo was verified loaded. No live station record or access link was changed. The local production workflow passed all single/batch reading, credit, approval, persistence and restore checks; 91 domain tests and TypeScript/build checks also passed.

The existing 118KB WebP station photo is served directly on sign-in and dashboard surfaces; the live image-optimizer request stalled for Safari's image Accept header. The sign-in page's public links disable automatic background prefetch, which was generating WebKit access-control errors; direct navigation is verified. No operational calculation or authorization rule changed. These checks remain browser emulation, with physical Home Screen installation pending a real iPhone.

# Pump Ledger

A fuel-station operations application inspired by FuelSetu. Version 0.3 provides local web and Android clients with persisted operational workflows. [Implementation inventory](IMPLEMENTATION.md) records coverage and remaining requirements; the full BRD/PRD remains the target.

## EC2 station pilot

[Production deployment guide](docs/production-pilot.md) covers the dedicated Ubuntu EC2 host, HTTPS, private S3 backups, monitoring, owner activation, signed Android delivery and station cutover. Deployment scripts and a CloudFormation template are in `deploy/ec2/`. Production initializes one empty station; it never uploads the local demo/sample database. The one-station pilot is deployed on a dedicated EC2 instance in Singapore using SSM, nginx and trusted Elastic-IP HTTPS. No sample data was transferred.

```sh
npm run production:package
PUMP_BUILD_DIR=.next-build npm run production:build
npm run test:production
```

Live web login: **https://52.77.43.35/login**. The permanently signed Android **0.3.3** release is `artifacts/pumpledger.apk`, preconfigured for the same server. Authenticated users can download it from `/mobile`. The owner receives a private 24-hour activation link and sets their own password; private activation files are not included in source archives.

`AWS_REGION=ap-southeast-1 npm run production:deploy:ssm -- STACK_NAME` installs a new dedicated pilot over SSM. The SSH deployment option remains available for operator-managed hosts. Production uses Node 24 LTS, closed registration, secure HTTPS sessions, hourly private S3 backups, five-minute health/disk/backup monitoring and twice-daily certificate renewal. [Live evidence](artifacts/production/deployment-inventory.json) records the target and source release; Android and web validation files are in the same directory.

## Run

Node 24+ and npm are required; tested with Node 24.21.0 LTS and Node 26.8.1. SQLite uses Node's built-in driver.

```sh
npm install
npm run demo
npm run dev:lan
```

Open http://localhost:3002. You can create a fresh workspace through registration without demo data. The opt-in demo creates a tenant, equipment and three staff accounts with random passwords printed once. It never resets an existing database. The default database is `data/pump-ledger.sqlite`; `PUMP_LEDGER_DB` selects another file. Existing demo credentials remain valid.

## Three-year sample workspace

```sh
npm run backup
npm run sample:data
# Validate the generated model without changing the database:
npm run sample:data -- --dry-run
```

This creates **Arjun Mehta / Triveni Fuels (Sample)** as a separate organization alongside existing accounts. Sign in as `arjun@sample.pumpledger.local` with the random owner password printed once by the import. Passwords are stored as salted hashes. Re-running the command leaves the existing sample workspace and password unchanged. Managers, accountant and attendants have station grants; the owner can provision their access through Settings.

The import covers the three years ending yesterday in IST. The account created on 6 October 2026 contains history from **6 October 2023 to 5 October 2026**, including 28,496 readings, 9,864 employee shifts, 1,356 deliveries, 6,576 stock observations, 3,285 matched digital settlements, six credit customers, 432 monthly operating expenses and 37,536 queued accounting postings. Andheri Urban and Panvel Highway each have four petrol and four diesel nozzles. Thane CNG Hub has the same liquid nozzles plus two CNG nozzles; CNG is measured in kg without a liquid tank. There are 50 staff accounts in total, including the owner.

All businesses and transactions are fictional. Mumbai-area price references come from PPAC, Mahanagar Gas and published fuel-price reports; representative price periods and intermediate CNG tariffs are approximations, not an exact daily price archive. Demand, staffing, payment mix and expenses are model assumptions with weekday/seasonal variation and annual growth. Liquid meter testing is returned to tank. Credit is repaid weekly and yesterday's digital receipts remain available for settlement. Accounting postings are queued locally; no external bank activity or export is simulated as completed. Revenue does not represent dealer profit.

[Sample summary and modelling assumptions](artifacts/three-year-sample-summary.json) records dates, equipment, counts, totals and source links without passwords. Generation checks every nozzle interval, payment balance, price/unit snapshot, tank stock/capacity, settlement linkage and customer credit limit before one atomic database import. Existing tenant states are verified unchanged. History screens paginate records, retaining full-period totals and complete CSV/XML exports. Use **Select pump → All pumps** for consolidated data, or select any individual station; Reports accepts historical date ranges.

`npm run test:sample-browser` checks an existing sample account against localhost without changing its operational records; supply its password through `PUMP_SAMPLE_PASSWORD` and optionally set `PUMP_SAMPLE_URL`. Validation includes all three scopes, period totals, grouped fuel units, chart-to-report navigation, date/fuel filtering, complete matching CSV exports, historical search/page navigation, fiscal-year CSV, balanced accounting XML and 320/390px mobile layouts. Its result is recorded in `artifacts/sample-browser-validation.json`.

## Working workflows

- **Station setup:** create independent pumps; save organization, name, address, city, state, pincode, OMC, GSTIN and phone; list every pump and switch the selected scope; edit all details, archive/restore with history retained, or delete empty stations with typed confirmation. At least one active station is required. Equipment, stock, shifts and staff grants belong to a pump. Owner can view consolidated records.
- **Equipment and staff:** liquid/CNG products and prices, liquid tanks, calibration tables/reserve thresholds, nozzle references, user provisioning, pump grants/removal, deactivation/reactivation and password changes.
- **Employee shifts:** assign one or more employees at a station, schedule start/end times in IST, prevent overlapping assignments, edit with history, complete or cancel. These records do not create sales or accounting entries.
- **Manager readings and payments:** owners/supervisors post a nozzle reading at any time with actual Cash, UPI, Card and Customer credit amounts. Shortages and excesses save with an owner-only notification and an audited approval requirement; matched readings remain immediately eligible. UPI and Card remain separately recorded and roll up to Digital for accounting and bank matching. The last accepted meter is the next opening reference. Price/unit snapshots, testing/return/own use/sampling, reset evidence, online photos, credit limits and stock validation apply. Sales, stock, receipts and queued accounting save atomically without an employee shift. Pending payment variances block accounting export and bank matching until the owner approves.
- **Owner approvals and notifications:** Approvals → Readings consolidates Pending and Approved payment variances across all pumps. Approve an individual interval or combined batch with an audit note, including from All pumps. The header bell shows unseen counts and a compact inbox; View all notifications opens the full paginated inbox. All/Unseen/Seen filters, Mark seen, Mark unseen and Mark all seen persist independently for each owner. Notifications refresh every 15 seconds while the app is visible. Opening the bell or marking a notification seen does not approve a reading. Further operational approval sections can be added when their workflows are implemented.
- **Multiple nozzle readings:** choose Readings → Add reading → Multiple nozzles. Meter collects every selected closing totalizer with a shared minute-only IST observation time. Payments collects four combined Cash/UPI/Card/Customer credit amount fields, with a live payment total and shortage/excess. Confirm shows all nozzle sales and the combined split before Save readings. Payments are allocated proportionally across nozzle sales in exact paise, after confirmed fleet credit; every row and channel total is conserved. The whole batch posts once or rolls back. Adjustments, reset evidence, references and photos remain per nozzle. Batch photos share a 3 MB upload allowance. Cancel/Resume and mode switching retain the in-page entry.
- **Corrections:** owner can correct the latest reading on a nozzle with a reason; prior snapshots and accounting/customer-credit reversals are retained. Matched digital receipts must be returned first. Earlier meter intervals are locked once later readings depend on them.
- **Historical sessions:** previous combined shift/readings records remain at `/readings/legacy`. Finish/sign off any open sessions before independent readings use their nozzles. Old approval snapshots and export records remain available; they are not duplicated as new sales.
- **Stock:** incoming deliveries, calibrated dip/direct volume observations, timestamped book comparisons, tank book movement and bowser stock transfers.
- **Customer accounts:** prepaid/postpaid ledger, receipts/refunds, available balance/limit, discounts, participating outlets, transaction history and statement CSV.
- **Fleet fueling:** vehicles/drivers, scoped identity QR, online expiring reservations, cancellation/revocation, one-time quantity confirmation and discounted account posting. New fleet fueling selects a nozzle without a sales shift; the next reading incorporates its already posted credit/discount once. Per-vehicle transaction/day limits include pending reservations; deactivating identities cancels pending authorizations. Fleet customers have a separate scoped portal.
- **Rewards:** program configuration, enrollment/referrals, purchase earning, expiry, point reservation, fulfillment/reversal and customer reward portal.
- **Finance:** expenses/reversals, statement CSV import, gross/fee/refund/net validation, digital receipt matching and audited return for corrections.
- **Delivery:** bowser configuration, internal loading, customer orders, delivery acknowledgement, stock depletion and invoice posting once.
- **Reports:** IST business-date presets/custom ranges, comparative analytics, adaptive daily/weekly/monthly charts with record drill-down, grouped fuel quantities with L/kg separate, pump comparisons, employee differences, audit summaries, full-period sales CSV and immutable approved report JSON. Browser print can save PDFs.
- **Accounting:** approval-eligible queue with date/status/activity/reference filters, human-readable source links, stable voucher IDs, complete matching CSV and Tally XML exports. Cash, digital clearing and cash differences remain separate. Live Tally/Zoho posting is not connected.
- **Outages:** reading/opening/handover drafts and bounded device queue. Transaction IDs survive storage/retry; reconnect revalidates scope, assignment, revision and shift status. Rejected captures stay visible in Settings. Lost-response retries retain the original transaction ID and capture time. Server health is checked rather than inferred from browser connectivity. Photos need an online upload; there is no service-worker offline app shell.

## Android on localhost

```sh
npm run android:build
```

Download the debug APK from http://localhost:3002/mobile or install `artifacts/pumpledger-local.apk`. On a phone on the same Wi-Fi, set the app server to the computer’s LAN address shown on that page, including port 3002. On the emulator use `http://10.0.2.2:3002`. Keep the local web server running: Android shares the same backend and records. See [Android instructions](android/README.md).

New owners can register independent workspaces and follow the launch checklist. Owners can issue expiring, single-use password links for staff without sending passwords; links are hashed in storage and revoke prior sessions when used.

The shared operational interface uses orange, blue and white, with grouped, searchable navigation and a mobile bottom dock. The overview defaults to 30 IST business dates, with today/yesterday, financial-year, all-history and custom views. It separates period sales from current customer debt, estimated overdue balances, unmatched digital receipts and stock cover. Pump cards compare period sales and keep liquid/CNG volumes separate; the dashboard shows the latest reading per pump in consolidated view. Switching pumps retains the current section. Reading capture groups meter, payments and evidence; four amount fields show actual collections with a live total and shortage/excess. Reading history supports date/fuel/nozzle/search filters, adjustable page size, complete matching exports and compact phone cards with detailed records one tap away. Setup progress counts completed work, including workspace creation.

Lists now emphasize readable activity cards rather than full technical tables. Meter/payment details, team members and delivery references expand on demand. Filters start compact and reading filter chips can be removed individually. **Add reading** opens a dedicated capture workspace: tap a fuel-coded nozzle card, enter the full meter value beside the last saved value, enter actual payment amounts, and confirm the reading. Fuel quantity and sales calculate immediately. Cash, UPI, Card and Customer credit fields remain visible together, with no channel or Split payment shortcuts. References are generated and remain editable. Optional camera/photo evidence and adjustments stay available. Closing and resuming the workspace retains the draft while the page stays open; payment differences require owner approval; missing credit customers still block confirmation. Shift assignment has searchable employee selection. Fleet accounts have a switcher, and limits/status editing opens separately from the vehicle summary.

Run `npm run test:interaction` with `PUMP_SAMPLE_PASSWORD` to verify these interactions against the existing sample account without posting transactions. Screenshots and validation results are saved under `artifacts/interaction-review/`; all tenant operational-state fingerprints must remain unchanged.

The richer station identity uses blue hero surfaces, warm and blue financial cards, dimensional icons and original realistic station imagery served locally. A bounded photo card responds to mouse movement; short hover/menu transitions respect reduced motion. Phone layouts reserve space for the photo so it cannot cover text or controls.

## Validate

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:browser
npm run test:batch
npm run test:approvals
PUMP_BUILD_DIR=.next-build npm run production:build
npm run test:visual
npm run test:production
```

The 91 automated tests use isolated temporary databases/storage. The sample tests additionally check three-year continuity, stock and payment balances, next-reading/correction workflows and balanced voucher output at full history size. The browser suite starts a separate server on port 3101 and temporary database; it exercises two-pump persistence, validation errors, operator/supervisor/owner/fleet permissions, full shift approval, offline reconnect and locked-shift rejection, customer receipts, fleet QR, rewards enrollment, finance, deliveries, stock, exports and mobile layout. It also checks the responsive glass interface, keyboard navigation and reduced-motion behavior. The production visual suite checks 19 public/operational screens at five widths from 320px to 1440px, navigation focus and decorative parallax. `PUMP_APPROVALS_PRODUCTION=1 npm run test:approvals` also validates the owner inbox against the production build. The focused owner inbox suite runs on port 3106 and checks cross-pump approval, automatic notification updates, per-owner seen states, role restrictions and five responsive widths. Screenshots are in `artifacts/`. `PUMP_SAMPLE_PASSWORD=… npm run test:interaction:snapshot` reviews a consistent copy of the existing sample account on port 3105 after a production build; live user activity cannot invalidate its data fingerprint. Tests do not change your operational database. The Android suite covers station persistence, independent employee assignments/completion, operator restrictions, manager reading/payment capture, photo transport/access, repeated nozzle intervals and sales/accounting report access.

## Backup and restore

```sh
npm run backup
# Or choose a new destination:
npm run backup -- /absolute/path/new-backup.sqlite
```

The command creates a consistent SQLite snapshot using `VACUUM INTO` and refuses an existing destination. Automated tests verify a restored snapshot contains state, audit and idempotency records. For restoration, stop all app processes, preserve the current database and its WAL/SHM files, then copy a verified backup to a new path and run with `PUMP_LEDGER_DB` pointing to it. Test restoration before replacing the original.

## Current boundaries

iPhone and iPad users can install the Home Screen web app from [the live install page](https://52.77.43.35/ios). See [iOS installation and validation](docs/ios-installation.md). It shares the production backend and requires connectivity. This is separate from native TestFlight/App Store distribution.

The EC2 pilot is deployed and tested with one empty station. The owner must enter actual station details, rates, opening meters/stock, staff and customer balances before recording live operations. No live payment/POS/bank feed, OCR provider, Tally agent, Zoho OAuth, push/SMS, subscription billing, multilingual UI, attendance/geofencing or verified email/SMS customer recovery is connected. See the implementation inventory for finer workflow gaps.

Tally XML is an accountant-reviewed handoff. Create the referenced ledgers and validate representative vouchers/tax treatment in your company. Re-importing can duplicate vouchers depending on Tally settings: stable IDs alone do not guarantee deduplication. No external posting or duplicate-prevention certification is claimed.

SQLite persists one transactional JSON aggregate per tenant, plus separate accounts/sessions/audit/media/idempotency tables. Use a durable single host; ephemeral/serverless storage is unsupported. Normalized storage migration, measured production capacity and an independent security assessment remain outside this pilot. The EC2 scripts include monitoring and backup retention; validate them on the actual host. Local drafts/queue remain on the device across logout, isolated by tenant/pump/user; use trusted devices and clear captures in Settings. Production cookies require HTTPS.

New reading/payment entries require an online connection and retain their request ID for an uncertain-response retry. The numeric offline queue is retained for historical session captures; it does not authorize a financial reading/payment bundle offline.

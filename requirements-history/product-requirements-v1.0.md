# Pump Ledger product requirements

This document defines the required experience, business rules and system behavior for Pump Ledger. It describes a shift-centred product for attendants, managers and owners, supported by stock and financial records. Version 1.0 is a draft baseline dated 5 October 2026; priorities are proposed and implementation status refers to the local working tree, not a production certification.

Read the [business requirements](business-requirements.md) for the problem and intended value, and the [acceptance plan](acceptance-and-rollout.md) for test cases, rollout gates and unresolved decisions.

## 1 Product model

The employee should answer “What do I need to do now?” The manager should answer “Which records need checking?” The owner should answer “What happened, what remains unresolved, and can I approve this shift?”

All three work areas connect to the same shift, but not every underlying event is a shift event. A tank measurement has an actual observation time. A credit payment can clear an older sale. A card settlement can arrive after the shift is signed off. The model must preserve those distinctions.

```mermaid
flowchart TD
    A[Manager prepares shift and assigns nozzles] --> B[Employee checks opening reference]
    B --> C[Employee works and captures receipts and exceptions]
    C --> D[Closing readings and whole shift handover]
    D --> E[Manager records and checks fuel and money]
    T[Tank observations and deliveries with actual times] --> E
    E --> F{Missing evidence or differences}
    F -->|Yes| G[Investigate and correct or explain]
    G --> E
    F -->|Review complete| H[Owner reviews and signs off]
    H --> I[Consolidated shift report]
    I --> J[Separate credit and bank settlement follow up]
```

This is the intended operating process. Present software gates for sign-off are narrower than a full approval of all tank evidence; see FR-16 and FR-18.

## 2 Roles and access

Current main-app permissions distinguish owner, manager and accountant. Staff authenticate separately by phone and PIN; staff records distinguish attendant and staff manager. A title such as “manager” in one identity system does not automatically grant access in the other.

| Action | Attendant staff app | Staff manager app | Main manager | Accountant | Owner |
|---|---|---|---|---|---|
| Own shift opening check and handover | Assigned work | Assigned work | Review via main app | Read authorized reports | Review via main app |
| Capture nozzle, dip, tank-screen or slip evidence | Available subject to capture rules | Available subject to capture rules | Main review and entry tools | No operational editing through `can.edit` | Main review and entry tools |
| Capture expense bill in staff app | No | Yes | Main expense tools | Finance tools where `can.money` applies | Yes |
| Assign nozzles or change operational shift records | No | No implied main-app authority | Yes | No | Yes |
| Check or return employee submissions | No | No implied main-app authority | Yes | No | Yes |
| Create or resolve shift investigation notes | No | No implied main-app authority | Yes | No | Yes |
| Finance mutations | No general access | No general access | Where route allows | Where route uses `can.money` | Yes |
| Sign off or reopen a shift | No | No | No | No | Yes |
| Administer protected setup | No | No implied main-app authority | Limited by route | Limited by route | `can.admin` authority |

This matrix describes core guards, not a claim that every existing route has been exhaustively permission-tested. The pilot must verify direct requests as well as hidden buttons. All reads and writes must enforce organisation/pump scope. A user must not gain access by changing an identifier in a URL or form.

Proposed improvements: a reviewed permission inventory for every action, least-privilege support access, controlled manager delegation and an explicit stock-measurement responsibility. Delegated sign-off requires business approval; it is not currently available.

## 3 Navigation and experience requirements

| Surface | Primary question | Current route | Required presentation |
|---|---|---|---|
| Employee home | What is my next task? | `/m` | Assigned/current and unfinished work; language choice; clear task outcome |
| Employee shift | What remains for my shift? | `/m/shift` | Own nozzles, opening checks, closing capture, totals and manager feedback |
| Overview | What needs attention now? | `/` | Current shift, next action and concise money/stock warnings |
| Fuel sold | Are nozzle records complete? | `/work?area=readings` | Assignment and reading status before detailed calculations |
| Money and udhaar | Have we accounted for the sale? | `/work?area=payments` | Handover work, credit follow-ups and links to settlement records |
| Tank stock | What do we know about fuel remaining? | `/work?area=stock` | Measured quantity, tank, time, source, reserve and freshness |
| Shift workspace | Can this shift be reviewed? | `/work/[id]` | Checklist and the three work areas in shift context |
| Detailed records | Which entry needs correction? | `/shifts/[id]` | Focused reading/payment/summary views and advanced details |
| Shift report | What happened in this shift? | `/work/[id]/report` | Consolidated data, incomplete warnings and approval state |
| Analysis and registers | How is the business performing? | `/reports` and linked modules | Detailed reports without crowding staff tasks |

Present screens provide much of this structure. Usability remains to be observed with actual attendants and managers. “Readings available” means accepted ledger references exist; it must not imply that every employee personally checked the opening reading.

Required copy uses familiar names first: “Petrol” alongside MS, “Diesel” alongside HSD, “Money customers owe” alongside credit/udhaar. Show nozzle and tank identity persistently while entering data. Use Indian currency grouping, explicit L/kg/cm units, readable digits and text labels with icons. Color alone must never convey completion or error.

On a successful action, state exactly what was saved and what happens next. On a failure, preserve entered data where possible, explain the issue beside the field and offer a recovery action. Never describe an unsaved or pending upload as recorded. Confirm consequential changes such as sign-off or reopening through a deliberate action with visible context.

## 4 Functional requirements

Each requirement below states desired acceptance behavior. Status notes limit what may be claimed about the present implementation. A requirement marked Partial is not satisfied in full merely because related code exists.

### FR-01 Configure the outlet

**P0 · Partial · BR-02, BR-07, BR-09.** The owner must configure the outlet, products and units, tanks and calibration, dispensers/nozzles, staff, shift templates, prices and relevant margins. Required relationships must be validated before ordinary work starts.

Acceptance: a nozzle maps to the intended product and tank where applicable; invalid cross-pump references are rejected; prices have effective times; tank conversion method and units are visible; setup changes identify an actor. Missing configuration leads to a setup action, not a healthy zero dashboard. Existing settings cover the data, while a complete onboarding checklist and signed opening-balance migration are proposed.

### FR-02 Prepare shifts and assignments

**P0 · Present with policy gaps · BR-02, BR-04.** The manager must identify the shift by business date, start/end time and template and assign every operating nozzle to the responsible employee. Unassigned nozzles remain visibly pending and block owner sign-off.

Acceptance: staff see work belonging to them; an unassigned person cannot submit a handover for the shift; previous/next shift navigation preserves context; overnight shifts retain the right business date. Mid-shift employee replacement and shared-nozzle responsibility need a policy before being advertised as supported attribution.

### FR-03 Record the employee opening observation

**P0 · Present with a limited time window · BR-02, BR-04, BR-05.** An assigned employee must be able to compare the visible meter with the ledger's opening reference. Record employee, nozzle, shift, observed value, reference and match result.

Current behavior permits this during the first 30 minutes of a running shift. A difference or absent reference creates a manager investigation. The observation does not replace an accepted reading. Duplicate observations are refused; corrections go through the manager. The service compares values within 0.0005 of a unit. The window and precision policy require field validation.

Acceptance: a matching observation preserves both values; a mismatch retains evidence and creates an issue; a late or ended-shift attempt gives a clear manager escalation message. The checklist's opening-record completion is independent of whether all employees performed this observation.

### FR-04 Capture and associate readings

**P0 · Present and Dependent · BR-02, BR-04.** Employees must capture a cumulative nozzle totalizer through the staff app or configured WhatsApp channel. Authorized managers must have a manual fallback with the real observation time and source.

Acceptance: the correct nozzle and shift are identified; ambiguous extraction is not silently accepted; evidence remains accessible to reviewers; repeated inputs cannot create duplicate business events. Photos taken in the closing window are associated using the reading engine. The existing window is 30 minutes before to 120 minutes after shift end; earlier readings are intermediate. Old missing closings require manager entry instead of submitting a new photo into the wrong shift.

WhatsApp and external vision readers need configuration and pilot verification. Duplicate and image-quality checks exist, but reliable performance on the outlet's actual displays is not established by generated demo photos.

### FR-05 Review uncertain readings and corrections

**P0 · Present with audit verification required · BR-02, BR-05, BR-09.** A reviewer must inspect the image, extracted value, check results, nozzle and timestamp, then accept, correct, reject or request a retake as the capture flow permits.

Acceptance: pending readings remain visible; rejected/superseded readings do not contribute as accepted evidence; corrected readings preserve the original link; a locked shift cannot be changed through a secondary capture route. Review status is separate from the owner's approval of the whole shift. Known status values include `needs_confirmation`, `auto_accepted`, `confirmed`, `rejected` and `superseded`.

### FR-06 Calculate fuel sale consistently

**P0 · Present with edge-case release gates · BR-02, BR-03.** All screens and reports must use the central ledger for throughput, non-sale deductions, value and margin. Respect effective prices, intermediate readings and recorded meter events.

Acceptance: identical inputs produce identical totals across the workspace and report; returned tests affect tank outflow correctly; a meter reset is bridged using documented before/after values; a price change without a boundary reading is flagged. A missing price, invalid negative net sale or unresolved price split must not silently appear as trustworthy final value. The latter blocking policy needs explicit verification and hardening; calculation flags alone do not prove sign-off prevents every such case.

### FR-07 Submit a whole-shift handover

**P0 · Present · BR-03, BR-04.** After shift end, an assigned employee submits totals for cash, UPI, card, credit, fleet, wallet and other, with an optional note. Totals include amounts handed over earlier in the same shift.

Acceptance: each amount is finite, nonnegative, at most two decimal places and within the existing maximum of ₹100,000,000 per channel; note is at most 500 characters; stale revision submissions fail clearly. Submission creates a declaration only: it must not create collections or customer credit. A checked declaration requires manager return before employee correction. Zero is an explicit amount, not evidence that the employee has submitted.

### FR-08 Record what the manager checked

**P0 · Present with operational-policy gaps · BR-03, BR-09.** The manager counts cash and records payment entries and customer-specific credit. The system compares recorded channel totals with the employee's declaration.

Acceptance: a manager cannot mark the declaration checked when any channel differs, even if the grand totals match; a returned handover has an explanatory note; revisions and reviewer identity are retained. If a checked declaration no longer matches recorded entries, it appears as changed and requires rechecking. Explicitly checking a zero-money or credit-only declaration creates one zero cash acknowledgement if no collection entry exists, avoiding a false missing-handover state.

Existing manager-entered handovers may be used without an employee app submission. Collection entry is additive; the product must help distinguish an additional handover from correction of an earlier amount. Formal cash denomination counting and till-expense adjustments are proposed decisions, not assumed present.

### FR-09 Explain payment differences

**P0 · Present · BR-03, BR-05.** Show expected sale, recorded channel totals and employee-level differences only when the necessary readings and handover evidence are ready.

Acceptance: incomplete work shows “Pending” rather than a finalized shortage; a negative difference is labelled short and a positive difference extra; two opposite employee differences remain visible even when the shift total is zero. Existing workflow attention uses an absolute difference of at least ₹1, while channel matching uses paise precision. The threshold must be disclosed and agreed; it is not automatic permission to write off smaller amounts.

### FR-10 Manage customer udhaar

**P0 for identifying shift credit; P1 for follow-up automation · Present/Partial · BR-03, BR-08.** A credit sale must identify the customer, amount, shift and responsible employee, plus available vehicle or supporting evidence. Customer payments reduce outstanding credit without creating a second sale.

Acceptance: shift credit appears once in accounted-for sales; customer balances reproduce from slips and payments; ageing and credit limits support follow-up; old credit payment is not included as a new shift's fuel sale. Existing ageing uses oldest-slip-first allocation into 0–30, 31–60, 61–90 and over-90-day buckets. Enforced credit authorization, due-date policy and automated escalation require explicit decisions; an over-limit indicator alone is not a sale-blocking control.

### FR-11 Reconcile digital and bank receipts

**P1 · Present and Dependent · BR-03, BR-08.** The system must distinguish a recorded digital receipt from its bank settlement, preserve references and expose unmatched or partially matched items.

Acceptance: the same supported transaction reference cannot post a slip twice; mismatches remain available for review; fees and net settlements are accounted for separately from gross sale; a later bank credit does not duplicate the sale. Statement import and matching code exists. Automatic bank/mailbox integrations are configuration-dependent and described as parked in repository guidance. No live-feed SLA or provider access is assumed. Refunds, reversals, chargebacks and cross-day partial settlements require explicit scenario validation.

### FR-12 Record physical tank measurements

**P0 · Present with validation dependencies · BR-07.** Staff must identify the liquid-fuel tank, actual observation time, source and relevant fuel/water heights or screen values. Dip conversion uses the tank's calibration chart where present, otherwise the configured geometry fallback.

Acceptance: the UI makes cm entry versus internal mm conversion clear; no calibration or geometry yields an unavailable conversion, not a trustworthy zero; confirmed tank-screen readings retain their source; CNG does not receive a liquid dip workflow. The latest measurement must show its timestamp and whether it is stale. A measurement at a different time must not be silently labelled the shift's exact closing stock.

### FR-13 Record fuel deliveries

**P0 · Present with operational validation required · BR-07, BR-09.** The manager must record receipt against the correct tank and actual time with relevant quantity, invoice and available density/evidence fields.

Acceptance: the receipt affects the correct stock interval once; differences between invoiced and received quantities remain explainable; a delivery during a shift is not counted as nozzle sales. Unloading cutoffs, concurrent sales and late entry rules must be agreed with the station and tested. A stock receipt does not by itself prove the supplier invoice was paid.

### FR-14 Compare stock and support replenishment

**P0 for evidence and differences; P1 for planning estimates · Present/Partial · BR-07.** Show measured stock, expected stock where comparable inputs exist, stock variance, reserve and estimated cover. Explain the source and time of every measurement or estimate.

Acceptance: missing and stale inputs cannot produce an all-clear status; the user can reach the measurement and delivery records behind a warning; liquid tank outflow includes relevant non-sale movements; estimated hours above reserve are labelled as estimates. Site calibration and tolerance settings must be validated. A stock warning must not assert a theft or leak diagnosis. Per-shift mandatory stock review and a separately approved stock state are proposed.

### FR-15 Manage investigations

**P0 · Present/Partial · BR-05, BR-09.** Managers and owners can create an issue in readings, payments or stock with a description and responsible person, then resolve it with an explanation. It remains linked to the shift and audit history.

Acceptance: open notes block sign-off; resolution does not delete the original issue; empty descriptions/responsibility and unexplained resolutions are rejected; signed-off shifts require reopening for changes. Present responsibility is free text, not an assigned user with notification, due time or escalation. Structured ownership, severity, evidence attachment and ageing-based escalation are proposed P1 improvements.

### FR-16 Guide completion and sign-off

**P0 · Present with scope limits · BR-01, BR-06, BR-09.** The workspace must derive completion checks from records and propose the next actionable task. Owner sign-off is a deliberate server-validated action.

Current checks cover assignments, opening records, complete fuel readings, money/udhaar and differences. Sign-off requires an ended shift, complete accepted nozzle records, assignments, recorded handovers for employees with positive expected sales, no open issues and checked matching employee submissions where present. Remaining employee/shift differences require explicit acknowledgement.

Acceptance: the client cannot bypass these checks; a declaration submitted while sign-off is happening cannot escape the transaction's final workflow review; a balanced aggregate cannot hide incomplete records. The checklist is a guide, not a second ledger. Its stricter presentation of handover completion and the zero-sale sign-off policy need harmonization (D-05). Mandatory employee opening observations and a shift stock approval are not current sign-off gates.

### FR-17 Correct a signed-off shift

**P0 · Partial · BR-09.** Only the owner may reopen a signed-off shift, after which controlled corrections and reapproval are possible.

Present code records reopening in the audit log and changes the shift back to closed. Proposed acceptance adds a required reason, an impact summary, notification to relevant reviewers and explicit report revision lineage. Original records and earlier approval evidence must remain retrievable. Changes to readings, credit or effective prices may affect later shifts or reports; the correction workflow must disclose those consequences.

### FR-18 Produce the owner report

**P0 · Present/Partial · BR-06.** Provide a consolidated report with pump, shift, interval, preparation time, sale by product/unit, channel totals, employee differences, customer credit, tank evidence, deliveries, checklist and investigation notes.

Acceptance: incomplete readings and assignments are visible; recorded UPI/card totals are not labelled bank-settled; employee differences survive aggregation; the report states draft or owner-signed-off. Current print/save-PDF uses the browser print dialog. Layout and pagination still require browser verification.

The report is recalculated from records available when opened. It is not an immutable published snapshot. Tank dips and confirmed screens are selected inclusively from shift start through shift end; receipts use start-inclusive/end-exclusive selection. A boundary measurement may therefore support adjacent reports and must not be added as two stock movements. Formal report versioning, approval identity presentation and automated distribution are proposed enhancements.

### FR-19 Provide supporting finance and records

**P1 · Present/Dependent · BR-08, BR-09, BR-10.** Preserve access to expenses, recurring expenses, OMC invoices/payments, fleet receivables, margin/profit analysis, exports and register records without overwhelming the shift workspace.

Acceptance: margin is distinguishable from sale and cash; operating expenses remain visible in profit analysis; an accounting export reconciles to the selected period and identifies its scope. Existing Tally XML is an export capability, not proof of a live accounting synchronization. Recovery workflows must never trigger an automatic employee deduction from a detected difference. Legal and business authorization require separate validation.

### FR-20 Deliver reliable messages and reminders

**P1 · Present and Dependent · BR-01, BR-05, BR-08.** Configured capture and notification channels must preserve delivery state and support recovery from failures. Reminders must be relevant to the recipient's responsibility and avoid duplicate alerts.

Acceptance: repeated inbound provider events do not duplicate records; failed background work is discoverable; scheduled summaries do not imply approval; templates and recipients are configured and verified before live use. Existing queue, scheduler and WhatsApp paths provide infrastructure. Structured investigation reminders and a tested operational escalation policy remain proposed.

## 5 Business rules and calculations

### 5.1 Fuel quantities and value

Without meter events, throughput equals closing totalizer minus opening totalizer. With a reset or CPU-card change, sum the segments using the documented before/after values.

The implemented liquid-fuel equations are:

```text
Net sale quantity = throughput − testing − own use − sampling − tanker top-up
Tank outflow = throughput − testing returned to tank − tanker top-up
```

Thus fuel dispensed for own use may be excluded from sale while still leaving the tank. Returned test fuel affects inventory differently from an unreturned sample. Store the reason and quantity so a manager can explain the adjustment.

The ledger prices consecutive reading segments at the price effective at the segment's start and flags a price change inside a segment without a boundary reading. Current non-sale deductions are valued at the opening price. This is an implemented convention that needs business approval for price-change shifts; it must not be presented as exact event-level pricing without supporting readings.

Quantities are rounded to three decimals in the calculation helpers and money to two. Preserve product units in presentation. Some internal names retain an `L` suffix even for generic quantities, so consumers must use the product's unit rather than infer it from the property name.

### 5.2 Money and credit

```text
Accounted-for amount = cash + UPI + card + fleet + wallet + other + customer credit
Employee difference = accounted-for amount − expected sale value
Customer outstanding = eligible credit sales − applied customer payments
```

A negative employee difference is short; a positive difference is extra. “Accounted for” includes money owed by customers and is not equivalent to cash in hand or bank balance. A handover declaration is not a financial posting. Credit must not be entered both as a generic collection and a customer slip for the same sale; existing aggregation can include both, so prevention and migration checks are a release requirement.

Till expenses, cash floats, advances and refunds require separately defined adjustments if they affect the expected physical cash. The current shift comparison must not silently subtract arbitrary expenses. Customer payments on earlier credit reduce debt; they must remain distinguishable from payment for this shift's sale.

### 5.3 Stock comparison

```text
Expected closing stock = measured opening stock + receipts − tank outflow
Stock variance = measured closing stock − expected closing stock
```

Positive variance means measured stock exceeds expected stock; negative means it is lower. These formulas require comparable intervals, valid calibration and appropriately timed movements. A later dip cannot be compared with an earlier book position without accounting for movements between those times.

Measurement error, water, calibration, timing, temperature-related effects and missing movements can affect interpretation. The application has tolerance and exposure calculations, but these do not establish a physical cause or regulatory breach. Do not deduct evaporation twice if an allowance is already part of the comparison policy. The site must approve how any allowance is used.

### 5.4 Missing data and finality

An absent amount, absent handover, explicit zero, pending reading and accepted zero-volume shift have different meanings. The system may calculate partial totals internally, but the presentation must disclose incompleteness and withhold a final difference.

“Submitted” means the employee sent a declaration. “Checked” means it matches recorded channel entries at the checked revision. “Signed off” means the owner approved the shift under the configured gates. None means all digital payments have settled, all customer credit is paid or all stock discrepancies have a proven cause.

## 6 Workflow states

| Object | States and transitions | Control |
|---|---|---|
| Shift | Stored `open`, `closed`, `reconciled`; owner reopening returns reconciled to closed | Running/ended is also derived from time; UI readiness is derived from evidence |
| Employee handover | No submission → submitted → checked or returned; returned → submitted | Revision checks prevent stale overwrite; checked requires return before staff edit |
| Checked handover with changed records | Stored checked, displayed changed | Derived comparison requires manager recheck; do not confuse with a stored enum |
| Opening observation | Recorded match or mismatch | One observation per shift/staff/nozzle; mismatch creates investigation |
| Investigation | Open → resolved | Resolution explanation and actor retained; unresolved issue blocks sign-off |
| Reading | Needs confirmation → confirmed, or auto accepted; rejection/supersession as appropriate | Original evidence and correction relationship retained |
| Bank settlement | Separate financial matching lifecycle | Must not inherit the shift's approval status |

State labels must explain the user's next action. “Shift running” does not mean every opening is complete. “Ready for owner review” is not sign-off. Creating a report does not advance the workflow.

## 7 Data and audit requirements

| Domain | Principal records | Required relationship or evidence |
|---|---|---|
| Organisation and access | organisations, users, sessions, pumps, staff | Tenant/pump scope, role, active status and actor |
| Equipment and configuration | products, tanks, dispensers, nozzles, price/margin versions | Unit, equipment mapping, calibration and effective dates |
| Shift operations | templates, shifts, assignments | Actual start/end, business date, employee responsibility |
| Capture | inbound messages, photos, readings, meter events | Source, actual observation time, extracted/accepted values, correction links |
| Employee workflow | opening checks, handovers, shift issues | Observed/reference values, revision, channel declaration, reviewer and resolution |
| Stock | dips, tank snapshots, receipts, density, tests, non-sale dispenses | Tank, timestamp, quantity, source and return-to-tank treatment |
| Money and credit | collections, customers, credit slips, credit payments, fuel slips | Employee/shift, channel, customer, amount and external reference where available |
| Supporting finance | bank transactions, OMC credits/invoices/payments, expenses, recoveries | Allocation, settlement and decision trail |
| Operations | audit log, jobs, alerts, outbound messages | Actor, action, before/after values, failure/retry and delivery state |

Required audit coverage includes manual readings/corrections, assignments, collections, customer credit changes, handover submission/review, opening differences, issue resolution, configuration, sign-off and reopening. Current code has audit infrastructure and workflow audit entries; end-to-end coverage and atomicity of all older mutation paths still need review.

Proposed data controls include a retention schedule for evidence and logs, authenticated media access, backup restoration, production access review and export/deletion procedures consistent with approved obligations. Never place credentials, full payment-card data or unnecessary personal data in reports or diagnostic logs.

## 8 Nonfunctional requirements

These are proposed acceptance targets unless explicitly described as existing architecture. No current performance, availability or security certification is implied.

| ID | Requirement and target | Verification |
|---|---|---|
| NFR-01 | Enforce role and organisation/pump scope on every server read/mutation and media access | Negative authorization tests with valid foreign IDs, revoked sessions and direct requests |
| NFR-02 | Preserve financial integrity under retries, concurrent review and correction | Duplicate-event, stale-revision and concurrent sign-off tests; reconciliation invariants |
| NFR-03 | Core task pages p95 usable within 3 seconds; ordinary save acknowledgement p95 within 2 seconds on the agreed pilot network, excluding external extraction | Measure on representative phones with a proposed initial load of 20 active staff sessions and 5 reviewer sessions per outlet |
| NFR-04 | Long photo processing shows pending state and recoverable failure; a retry must not duplicate posting | Provider timeout, browser refresh and worker-restart tests; determine timeout budgets from pilot data |
| NFR-05 | Proposed production availability objective 99.5% monthly, with stated measurement and maintenance policy | Define monitoring before commitment; report incidents and user impact |
| NFR-06 | Proposed backup RPO 24 hours and RTO 4 hours for the pilot, subject to sponsor acceptance | Restore database and media into an isolated environment and reconcile sample records |
| NFR-07 | Core flows target WCAG 2.2 AA accessibility; support readable Hindi/English staff copy, keyboard/focus operation and touch use | Manual accessibility and translation review plus automated checks; formal conformance not yet claimed |
| NFR-08 | Secrets stay server-side; production disables demo shortcuts; personal data is minimized and access controlled | Configuration review, log inspection, media access tests and current security assessment |
| NFR-09 | Every provider/job failure has useful correlation and a discoverable operational state | Simulated failure traced from upload/message to job, record and user outcome |
| NFR-10 | Schema changes preserve existing data; rollback or forward-repair procedure is documented | Migration rehearsal on a backup, row-count/ledger comparison and restoration drill |
| NFR-11 | Core totals agree across workspace, report and export for the same scope | Golden data fixtures and reconciliation comparisons across output surfaces |
| NFR-12 | Network loss never displays an unsaved submission as saved | Disconnect during capture and save; show recovery guidance. Offline queued capture remains proposed |

The exact test device, bandwidth/latency, dataset size, monitoring exclusions, retention duration and support window must be agreed before these targets become service commitments. Increased multi-outlet load requires a separate benchmark.

## 9 Architecture and integration boundaries

The current application uses Next.js and React with TypeScript. Drizzle models the database; local development can use embedded PGlite, while configured deployment uses PostgreSQL. The central ledger and pure reconciliation helpers supply calculations. Background jobs support ingestion, extraction and notifications.

| Interface | Current scope | Requirement before live reliance |
|---|---|---|
| Staff web app | Direct capture and shift tasks | Real-device and weak-network testing |
| WhatsApp | Inbound webhook, bot commands, messages and scheduled work | Approved live setup, recipient/template checks, deduplication and failure drills |
| Photo extraction | Local/mock/provider reader implementations | Labelled field-photo evaluation and accepted-error review |
| FCC report import | Export-file ingestion path | Outlet-specific format and authorization validation |
| Tank automation evidence | Photos of supported tank screens | Confirm display mapping and units; this is not a direct live ATG feed |
| Bank data | Statement import/matching and parked connector code | Provider access, settlement semantics and reconciliation test |
| Tally | XML export | Accountant import trial and scope/duplicate controls |
| FuelSetu | Product inspiration only | No integration exists or is required |

Do not run another process against the live local PGlite database while the development server holds it. Do not reset or reseed an existing environment to test this document. Automated tests and migration rehearsals must use isolated databases.

## 10 Known gaps and delivery focus

The most important remaining work is to prove a real full shift, settle the opening/stock/sign-off policies, test unusual financial events, verify authorization across all paths, and establish backup/provider failure recovery. Complete these before adding a broad set of new screens.

Specific gaps include offline submission, voice assistance, structured issue assignment and escalation, report snapshots, reopening reasons, formal manager delegation, enforced credit authorization, CNG supply reconciliation and validated automatic bank feeds. Existing tests do not establish these capabilities.

## 11 Source map for engineering review

| Requirement area | Repository evidence |
|---|---|
| Roles and staff identity | [auth.ts](../../src/lib/auth.ts), [staff-auth.ts](../../src/lib/staff-auth.ts) |
| Canonical totals | [ledger.ts](../../src/lib/ledger.ts), [sales.ts](../../src/lib/recon/sales.ts), [money.ts](../../src/lib/recon/money.ts), [stock.ts](../../src/lib/recon/stock.ts) |
| Workflow validation and states | [service.ts](../../src/lib/workflow/service.ts), [status.ts](../../src/lib/workflow/status.ts), [checklist.ts](../../src/lib/workflow/checklist.ts) |
| Employee tasks | [staff app](../../src/app/m), [employee work query](../../src/lib/queries/employee-work.ts) |
| Manager and owner workflow | [work routes](<../../src/app/(app)/work>), [shift actions](<../../src/app/(app)/shifts/[id]/actions.ts>) |
| Capture and reading rules | [capture.ts](../../src/lib/capture.ts), [readings.ts](../../src/lib/readings.ts), [reading checks](../../src/lib/rules/readings.ts) |
| Schema and migration | [schema.ts](../../src/db/schema.ts), [workflow migration](../../src/db/migrations/0009_shift_workflow.sql) |
| Finance and integrations | [finance modules](../../src/lib/finance), [bot modules](../../src/lib/bot), [jobs](../../src/lib/jobs) |
| Operating background | [operations guide](../operations.md), [deployment guide](../deployment.md); historical external claims require revalidation |

This map supports review; it does not substitute for testing every acceptance criterion. The user discussion defines the desired behavior when existing code and the agreed product outcome differ.

## 12 Glossary

| Term | Meaning in this product |
|---|---|
| Totalizer | The cumulative quantity displayed by a nozzle meter; a reading is not itself the quantity sold during a shift |
| Nozzle | The dispensing outlet whose readings contribute to sale and employee responsibility |
| Underground tank | Storage whose remaining liquid fuel is measured independently of nozzle totalizers |
| Opening reference | The ledger's accepted starting meter value, usually derived from an earlier accepted reading |
| Opening observation | What the employee reports seeing at shift start; evidence compared with the reference |
| DSM or attendant | The employee operating assigned dispensing work |
| MS | Motor spirit, commonly called petrol |
| HSD | High-speed diesel, commonly called diesel |
| CNG | Compressed natural gas, with sales measured in kilograms in this application |
| Throughput | Quantity that passed through the meter before approved non-sale deductions |
| Non-sale movement | Metered fuel such as tests, sampling or own use that requires separate treatment from customer sale |
| Dip | A physical height measurement converted to tank volume using the appropriate calibration |
| Ullage | Unfilled tank space; interpretation depends on the tank's capacity and measurement convention |
| Book stock | Calculated expected stock after applicable receipts and outflow |
| Stock variance | Measured stock minus calculated expected stock for a comparable interval |
| Udhaar or customer credit | Fuel sold for which the customer still owes payment |
| Handover declaration | Employee's statement of whole-shift payment and credit totals; not a ledger posting |
| Collection entry | A recorded amount attributed to a shift, employee and channel |
| Settlement | Receipt/matching of funds in a bank or provider account, which may occur after the shift |
| Reconciled shift | Current stored state used for owner sign-off; its meaning is limited to the enforced approval rules |
| OMC | Oil marketing company supplying or governing the dealer relationship |
| FCC | Forecourt controller; the application can use supported exported reports |
| ATG | Automatic tank gauge; direct hardware integration is outside this release scope |
| ITPS tank screen | A supported tank-status screen captured as photo evidence; not a live data connection |
| RPO | Recovery point objective: the amount of recent data the agreed recovery process may lose |
| RTO | Recovery time objective: the target time to restore service after the defined incident |

## 13 Requirement change control

Keep each requirement ID stable. For a changed business rule, record the reason, approving business role, affected requirements and tests, migration or reporting impact, and target release. Mark replaced rules as superseded rather than silently reusing their identifiers for a different purpose.

After implementation, update the requirement's status only when source evidence and the relevant acceptance result support it. Link defects and decisions to the requirement. Review the documents after a pilot, significant workflow change, provider change or material new operating policy. Archive an approved baseline before revising it so later reports and test results can be interpreted against the rules that applied at the time.

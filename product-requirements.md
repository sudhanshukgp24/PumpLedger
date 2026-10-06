# Pump Ledger product requirements

This document defines the required experience, business rules and system behavior for Pump Ledger. It separates employee scheduling from manager-entered meter readings and their sales/payment records. Version 1.2 is a draft target specification dated 5 October 2026, expanded with FuelSetu-inspired fleet, loyalty, multi-outlet and integration workflows. Pump Ledger remains the working name. P0 is the operational pilot, P1 the commercial expansion, and P2 optional delivery scope.

**Evidence boundary:** this directory does not contain application source. Every inherited “Present”, “Partial”, “Current”, “implemented” or architecture statement is an unverified historical assertion from version 1.0, not a current build status. Existing FR-01–FR-20 IDs are retained; their acceptance behavior is desired scope. Validate implementation separately before claiming completion. FR-21 onward are proposed. Where section 14 changes a historical rule, section 14 governs the target behavior. The [original draft](requirements-history/product-requirements-v1.0.md) is preserved.

Read the [business requirements](business-requirements.md) for intended value, delivery phases and business decisions. The prior acceptance-and-rollout.md is not supplied; section 16 provides acceptance gates for this revision.

## 1 Product model

The employee should answer “When am I assigned, and with whom?” The manager should answer “What has this station sold since its last reading, and how was it paid?” The owner should answer “Do sales, payments, stock and accounting reproduce from the posted records?”

Employee shifts and meter-reading intervals are separate records. An employee shift assigns one or more authorized employees to an outlet and a start/end schedule; it can be edited, completed or cancelled without producing financial transactions. Multiple shifts are permitted, but one employee cannot have overlapping active/scheduled assignments across outlets.

Managers (owner/supervisor) can record a nozzle totalizer whenever needed without an employee shift. The previous accepted totalizer becomes the new interval's opening reference. A reading and its cash/digital/customer-credit allocation post together in one transaction. Cash + digital + credit must equal net calculated sales at paise precision; account limits, stock sufficiency and a current meter reference are checked before any part is saved. Litres and kilograms remain separate.

```mermaid
flowchart LR
  A[Employee shifts] --> B[Schedule and employee assignments]
  C[Manager reading and payments] --> D[Nozzle interval and price snapshot]
  D --> E[Fuel sales and stock movement]
  E --> F[Finance and reports]
  E --> G[Accounting entries]
  C --> H[Cash, digital and customer credit]
  H --> F
  H --> G
```

Accepted readings retain observation time in IST business-date context, actor, server time, reference, adjustments and optional photos. Same-request retries must not post again; stale nozzle references must fail visibly. Entries must follow the last reading's observation time; insertion into an already accepted historical interval is not supported.

An owner may correct the latest reading on a nozzle with a reason. Corrections preserve the full prior snapshot, reverse its old accounting/customer-credit posting and replace the current record atomically. Matched bank receipts must be returned before correction. Earlier readings are locked once a later interval depends on them. Meter reset evidence requires valid before/after totalizers and a reason.

Confirmed fleet transactions remain separate authorization/account events, attached to the next reading for their nozzle. Their credit and discounts count once in meter-sales reconciliation; they are never billed again. Pending authorizations block that nozzle's reading, and product price changes wait until pending/confirmed unrecorded fueling is resolved.

This approved product-model change supersedes earlier shift-closing windows, mandatory employee nozzle assignment, whole-shift financial handover and owner-sign-off requirements for **new** records. FR-02–FR-09 and FR-16–FR-18 below describe the retained historical combined workflow where they contradict this model. Existing combined records remain in `/readings/legacy` with their original approvals, receipts and exports. They must be completed before independent readings begin on their nozzles; historical snapshots are not converted into new sales.

Current navigation:

| Surface | Purpose | Route |
|---|---|---|
| Shifts | Employee scheduling and assignments | `/shifts`, `/shifts/[id]` |
| Readings | Manager meter capture with matching payments | `/readings`, `/readings/[id]` |
| Historical sessions | Finish/review pre-separation combined records | `/readings/legacy`, `/readings/legacy/[id]` |
| Reports, finance, accounting | Combined current readings and retained historical sales | Existing routes |

Managers enter readings/payments; accountants can review/export them; operators can see their own employee schedules. Employee responsibility is not inferred from a reading interval because an interval can span several employee shifts. Future attendance/payroll attribution needs an explicit policy.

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
| Roles and staff identity | auth.ts (`../../src/lib/auth.ts`, historical reference not supplied), staff-auth.ts (`../../src/lib/staff-auth.ts`, historical reference not supplied) |
| Canonical totals | ledger.ts (`../../src/lib/ledger.ts`, historical reference not supplied), sales.ts (`../../src/lib/recon/sales.ts`, historical reference not supplied), money.ts (`../../src/lib/recon/money.ts`, historical reference not supplied), stock.ts (`../../src/lib/recon/stock.ts`, historical reference not supplied) |
| Workflow validation and states | service.ts (`../../src/lib/workflow/service.ts`, historical reference not supplied), status.ts (`../../src/lib/workflow/status.ts`, historical reference not supplied), checklist.ts (`../../src/lib/workflow/checklist.ts`, historical reference not supplied) |
| Employee tasks | staff app (`../../src/app/m`, historical reference not supplied), employee work query (`../../src/lib/queries/employee-work.ts`, historical reference not supplied) |
| Manager and owner workflow | work routes (`../../src/app/(app)/work`, historical reference not supplied), shift actions (`../../src/app/(app)/shifts/[id]/actions.ts`, historical reference not supplied) |
| Capture and reading rules | capture.ts (`../../src/lib/capture.ts`, historical reference not supplied), readings.ts (`../../src/lib/readings.ts`, historical reference not supplied), reading checks (`../../src/lib/rules/readings.ts`, historical reference not supplied) |
| Schema and migration | schema.ts (`../../src/db/schema.ts`, historical reference not supplied), workflow migration (`../../src/db/migrations/0009_shift_workflow.sql`, historical reference not supplied) |
| Finance and integrations | finance modules (`../../src/lib/finance`, historical reference not supplied), bot modules (`../../src/lib/bot`, historical reference not supplied), jobs (`../../src/lib/jobs`, historical reference not supplied) |
| Operating background | operations guide (`../operations.md`, historical reference not supplied), deployment guide (`../deployment.md`, historical reference not supplied); historical external claims require revalidation |

These paths are historical references to a repository not supplied in this workspace and are not verified links. This map supports future review; it does not substitute for testing every acceptance criterion. The user discussion defines the desired behavior when existing code and the agreed product outcome differ.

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

## 14 Expanded target behavior and scope precedence

This section replaces the earlier assumption that customer loyalty and queued offline capture are indefinitely excluded. Historical implementation notes remain evidence to investigate, not target constraints. Preserve the evidence, correction, unit and settlement distinctions in sections 1–13.

### 14.1 Product surfaces and permissions

Use one tenant-scoped platform with role-specific experiences; separate installable apps are not required. Android is the primary field target and responsive web supports management, finance and customer portals. Native versus installable web is an implementation decision after field-device testing.

| Surface | Required navigation and information | Authority |
|---|---|---|
| Owner | Home, shifts, reports, analytics, stock, customers and settings; selected outlet or all authorized outlets | Organization configuration and review; sign-off/reopen; scoped delegation |
| Supervisor | Current shift, waiting/working/submitted/checked operators, readings, collections, credit approvals, stock and exceptions | Assigned-outlet operations; no implicit owner powers |
| Operator | Home, own shift, sales/capture, history and settings; next task and feedback first | Assigned nozzles/work; no other employee's financial history |
| Fleet administrator | Balance/debt, transactions, statements, vehicles, drivers, QR credentials and alerts | Own customer account and permitted outlets only |
| Fleet driver | Own eligible fueling credential and authorized transaction receipts | No fleet-wide financial visibility unless explicitly granted |
| Loyalty customer | Loyalty QR, points, savings, visits, tier, rewards, history and referral | Own membership; cannot assign points or approve redemption |
| Accountant | Ledgers, settlements, expenses, reports, exports and sync status | Granted finance scope; no operational sign-off by default |
| Platform support | Time-limited tenant-granted diagnostic access | Audited access; no silent ledger mutation or unrestricted customer impersonation |

Tank measurement remains an assignable staff responsibility. A person may hold multiple explicit roles. Server-side authorization must enforce each organization, outlet and customer boundary, including PDFs, images, exports and notification destinations. Revoked assignments and roles take effect on subsequent requests.

### 14.2 Delivery sequencing

P0 retains FR-01–FR-18 core workflows plus essential finance/audit controls. Basic identifiable credit sales remain P0. FR-21–FR-29 and FR-31–FR-32 are P1 expansions unless a requirement specifies P0 foundations. FR-30 is P2. Run a complete single-outlet pilot before enabling commercial expansion. Individual P1 modules may release independently after their own gates.

Owner sign-off remains the default. Delegation must identify outlet, date range, permissions and approving owner. Historical 30-minute observation windows, monetary limits, precision and discrepancy thresholds are configurable policies to validate rather than universal market requirements. Configure them with visible explanations and audit history.

A missing daily price may show the last known value for reference with its effective time and warning. Final sale valuation requires a valid effective price or explicit reviewed correction. Never label a fallback as today's verified price. Price changes require boundary evidence or an explicitly unresolved valuation exception.

## 15 Additional functional requirements

### FR-21 Organization and multi-outlet oversight

**P0 tenant foundation; P1 consolidated UI · Proposed · BR-13, BR-17.** Owners create an organization and authorized outlets, choose an outlet, and view a consolidated scope. Each outlet retains equipment, staff assignments, pricing, shifts, account relationships and integration mappings.

Acceptance:

- Dashboard states outlet scope, interval, timezone, data freshness and pending records. Unconfigured or stale outlets do not display healthy zeros.
- Show revenue, physical volume by unit, accounted-for sales, actual collections, credit exposure and discrepancies as separate metrics.
- Organization totals reconcile to outlet totals for identical filters. Do not sum litres and kilograms into one volume or eliminate employee shortages against excesses.
- Shared fleet accounts and loyalty programs have explicit participating outlets; unrelated tenants never share balances implicitly.
- Switching scope updates every card, chart, export and alert consistently. Duplicate offline events cannot increase totals.
- Audit outlet creation, activation/deactivation, grants and configuration changes. Historical records survive outlet deactivation.

### FR-22 Fleet account lifecycle and funding

**P1 · Proposed · BR-08, BR-11.** Create customer accounts with contacts, participating outlets, billing rules, opening balances and a declared prepaid or postpaid model. Store account status and customer administrators separately from staff roles.

Target definitions:

```text
Prepaid balance = approved opening advance + receipts + refunds − net purchases − other authorized debits
Postpaid outstanding = opening debt + invoices/debits − allocated receipts − credit notes
Postpaid available limit = approved limit − outstanding − active reservations
Prepaid spendable = prepaid balance − active reservations
```

Do not display received-minus-used as postpaid debt. A hybrid model is deferred until allocation precedence and reporting are approved. Negative prepaid funds are blocked by default. Refunds and opening-balance corrections require finance authorization and an audit reason.

Acceptance: balances reproduce from immutable ledger events; customer payments are not fuel sales; pending receipts do not increase spendable funds; opening migration has a source and approver; inactive accounts cannot initiate new fueling; limits and low-balance thresholds are distinct. Statements show opening, purchases, receipts, credits, closing and outlet/customer scope. Age postpaid invoices using configured due dates, with 0–30, 31–60, 61–90 and over-90 days visible; explicitly label any transaction-age report that differs from overdue age.

### FR-23 Vehicles, drivers and QR-authorized fueling

**P1 · Proposed · BR-11, BR-17.** Fleet administrators maintain vehicles and drivers, permitted fuels/outlets, status, assignments and optional per-transaction/day limits. QR credentials identify a scoped authorization; they must not expose account balances or personal information to unauthenticated viewers.

Workflow: scan credential → validate account/driver/vehicle/outlet/fuel and limit → reserve an approved amount where required → dispense → confirm actual quantity/value → commit one sale and release unused reservation → provide receipt. Define reservation expiry and cancellation recovery before activation. If the station only records fueling after dispensing, it must not advertise pre-dispense enforcement.

Acceptance:

- Expired, revoked, copied/replayed transaction tokens and unauthorized outlet/fuel attempts fail clearly. Static identity QR requires an additional server-issued transaction authorization; possession alone is insufficient to approve unrestricted fueling.
- Unique transaction IDs and atomic reservation/commit prevent concurrent fueling from exceeding limits or posting twice. Unknown retry outcomes recover by ID rather than a new sale.
- Insufficient funds/limit block by default; scoped online supervisor override requires reason and permitted amount. Overrides are visible to owner and customer.
- Each sale links shift, operator, account, vehicle/driver where required, product, quantity/unit, price, discount, time and authorization result.
- Revoking a driver or QR prevents new authorization; historical transactions remain readable. Offline scanning may capture a draft but cannot approve credit fueling.
- A fleet customer can see and export only its own records. Fleet authorization is independent of loyalty membership.

### FR-24 Discounts and net sale reconciliation

**P1 · Proposed · BR-03, BR-11, BR-14.** Authorized owners configure percentage, flat-per-transaction or per-unit discounts with customer, product, outlet, validity, caps and approval history. Per-unit rules preserve litres versus kilograms.

Acceptance: the sale stores list value, rule version, discount, applicable tax breakdown and net payable. Round money deterministically to paise; discounts cannot create negative payable. Flat discounts apply once per transaction, not once per nozzle segment. Operator accounted-for expectations use the approved net payable, so a legitimate rebate does not appear as shortage. Reports expose gross, discounts and net; accounting receives the same net and mapping. Reversal uses original rule/price evidence; later rule changes do not silently reprice completed sales. Default prohibits stacking B2B discounts and loyalty benefits; an explicit approved stacking rule is required.

### FR-25 Customer loyalty and reward ledger

**P1 · Proposed · BR-12, BR-17.** An organization configures participating outlets and a loyalty program with earning basis, eligible products, tiers, redemption value, limits, expiry and budget. Customers enroll with required consent and receive an identity QR. Enrollment cannot grant staff access.

Workflow: identify member → record eligible purchase → post earned points once → show updated balance/tier → quote eligible redemption → authorize online → debit points and issue benefit → record fulfillment or reversal.

Acceptance:

- Store separate earn, redeem, expire, reverse and authorized-adjustment events; derive balance from the ledger. Monetary savings are confirmed benefits, not points multiplied by an assumed cash value.
- Concurrent redemptions cannot overspend points; retries do not duplicate earn or redemption. Voided sales reverse their linked benefits; already-spent points create a reviewable exception under an approved policy.
- Tier criteria clearly specify spend, volume or visits, qualification period and whether thresholds use AND/OR. Sample Silver/Gold labels do not hard-code reference-product thresholds.
- Rewards show availability, participating outlets, terms and expiry. Gift redemption includes fulfillment status; points deducted without fulfillment require recovery.
- Points cannot cross organizations by default. Transfers, monetary cash-out and sale of points are excluded.
- Users view points, savings, visits, tier progress and event history. Referrals require a qualifying event, uniqueness and abuse checks before bonus issuance.
- Program changes are effective-dated, preview their budget/balance effects and do not rewrite past activity. Member merges require verified identity and traceable transfer events.

### FR-26 Role dashboards, period reports and analytics

**P0 operating/period reports; P1 expanded analytics · Proposed · BR-06, BR-12, BR-13.** Provide distinct home screens and daily/weekly/monthly/custom reports; analytics offers 7/14/30/90-day views across sales, fuel, staff and customers. Required filters include outlet, business date/interval, product and unit.

Acceptance: distinguish event date, business date and settlement date; overnight shifts have deterministic inclusion. Every metric has an agreed definition and drill-down. Compare equivalent prior periods and disclose incomplete current periods; zero denominators display unavailable percentage. Separate revenue, margin, expenses and profit. Staff views preserve individual exceptions and do not publish unsupported blame rankings. Loyalty analytics distinguish enrolled, active and returning members; fleet analytics distinguish spend, debt and available funds.

Exports include scope, generated time, freshness, status and quantity units; PDF and CSV totals match screen totals. Signed-off reports have immutable revision snapshots (P1), approval identity and correction lineage. Reopening creates a new revision; source corrections never erase prior issued reports. Shared download links require authorization or scoped expiry and revocation.

### FR-27 Tally and Zoho Books connectors

**P1 · Proposed · BR-14.** Retain reconciled exports, then deliver one accountant-validated connector before adding the other. Tally may use a paired Windows agent and supported XML interface; Zoho uses approved authenticated APIs. External licenses/subscriptions remain customer-provided.

Acceptance:

- Map outlet to accounting company/organization, customer, supplier, product, ledger, tax treatment and voucher type; validate and preview before posting.
- Sales/invoices, receipts, expenses/payments, purchases and approved adjustments have explicit eligibility. Post approved finalized records by default; prepaid receipts are advances rather than duplicate revenue.
- Store source revision, external reference and a unique idempotency key. Retry/backfill and agent restart cannot duplicate entries. Handle uncertain external results by lookup/reconciliation before retry.
- Provide queued, posting, posted, failed and review-required status, useful error, authorized retry and backlog age. Distinguish permanent mapping failures from transient failures.
- Corrections after posting create approved amendments/credit notes/reversals appropriate to the external system; do not silently overwrite history.
- Protect pairing credentials, minimize connector privileges, support revocation and audit actions. The Windows agent is needed only for customers selecting that Tally path.
- A disconnected connector does not prevent station recording. Export/import and live sync must share duplicate controls or disclose and block overlapping posting.
- Finance verifies record counts and balances across systems for a representative period before activation. No certification or complete tax coverage is claimed without separate evidence.

### FR-28 POS, receipt OCR and settlement adapters

**P1 · Proposed · BR-03, BR-08.** Extend statement matching with authorized provider adapters where access exists and photo/OCR entry of POS settlement receipts. Provider names are candidates, not promised integrations.

Acceptance: preserve original image, extracted amount, provider/terminal, time, confidence and reviewer correction. Uncertain OCR needs human confirmation. Duplicate receipt/reference or repeated webhook does not post twice. Match gross recorded receipts to provider settlement batches and net bank credits, with fees, refunds, chargebacks and cross-day partial settlements separated. Unmatched and partially matched items remain actionable. Operational shift closure may precede settlement but reports must disclose that status. No direct card processing or storage of full card details is required.

### FR-29 Offline capture, localization and alerts

**P0 clear failure/manual fallback and English/Hindi; P1 durable queue and additional languages · Proposed · BR-04, BR-05, BR-15.** Queue scoped evidence drafts and uploads on approved field devices. Show captured locally, awaiting sync, accepted and failed states separately.

Acceptance: local event IDs survive restart; reconnect/retry produces at most one accepted event; preserve actual capture time and server time. Server rejects stale assignment, revoked access and locked-shift writes into an actionable conflict queue; no silent overwrite. Protect local data and define logout/device-loss/unsynced-draft handling. Cache has explicit expiry; stale stock or balances cannot appear live. Credit authorization, price/config changes, owner sign-off and reward redemption require online server validation.

Start with English/Hindi and extend to reviewed Marathi, Tamil and Telugu. Preserve units, readable numbers, local dates and accessible error messages across all screens and exports. Users can switch language without losing a draft. Photo capture supplements manual numeric entry; no mandatory OCR-only workflow.

Alerts cover missing work, unresolved differences, low stock, fleet thresholds, sync failures and daily summaries. Configure recipient, threshold, severity, cooldown and quiet hours; deduplicate retries and expose delivery failure. A notification cannot be the only record of a blocking issue. Respect customer communication preferences and avoid disclosing personal balances on lock-screen previews by default.

### FR-30 Bowser and fuel delivery module

**P2 · Proposed · BR-16.** Maintain vehicle/bowser stock locations, customer orders, dispatch, drivers, loading, delivery quantity/evidence, remaining stock, invoices and collections. GPS and route optimization require separate provider/scoping decisions.

Acceptance: loading from a station is an internal transfer unless explicitly a direct customer sale; paired source/destination movements conserve quantity. Gantry throughput and later bowser delivery cannot both create revenue for the same fuel. Record meter basis, transfers, tests, losses, returns and delivery acknowledgements. Invoice once against confirmed delivery or approved billing policy. Loaded minus delivered/returned/approved movements reconciles to remaining stock. Cancellation restores reservations without deleting recorded physical movements. Each delivery remains linked to source stock and customer financial events.

### FR-31 Onboarding, subscription and operational readiness

**P0 setup; P1 subscription operations · Proposed · BR-10, BR-13.** Guided onboarding captures owner/organization, outlets, equipment mapping, products/units, prices, staff, stock calibration and opening balances. Customer accounts and optional integrations follow core setup.

Acceptance: show setup completion and blockers; trial/demo data cannot mix with customer ledgers. Import files provide preview, validation, duplicate checks and an approved migration record. Train each role using a complete representative task. Commercial terms specify outlet count, entitlement, expiry, support scope and provider costs; no hard-coded FuelSetu price. Expiry gives notice and preserves authorized historical read/export access under agreed terms; it does not delete ledgers. Version changes must not strand unsynced field drafts; minimum-version policies include an upgrade/recovery path.

### FR-32 Attendance and customer access lifecycle

**P2 attendance; P0 access controls; P1 customer lifecycle · Proposed · BR-09, BR-17.** Attendance is optional and independent of meter sales, compensation or shift sign-off. Geofencing requires approved permissions, location retention and denied-permission fallback; attendance does not prove physical fueling. Payroll and automatic deductions remain excluded.

Customer authentication supports verified account recovery and revoked device/session access. Biometric unlock may use supported device facilities but never replace server authorization or store raw biometric data. Customer export/deletion requests require verification, policy-driven retention and auditable completion. Deactivation prevents new use without destroying records needed for financial reconciliation. Privacy disclosures must describe actual account, device, location, receipt and operational data processing; store declarations must agree with actual behavior.

## 16 Cross-module rules, data and acceptance gates

### 16.1 Ledger and domain additions

Extend section 7 with customer users/account memberships, vehicle/driver assignments, scoped QR credentials, fueling authorizations/reservations, prepaid/postpaid ledger events, discount versions, loyalty programs/members/events/fulfillment, outlet grants, report revisions, accounting mappings/outbox/references, settlement batches, offline events and delivery stock locations/transfers.

Each posting carries organization/outlet scope, immutable ID, event time, recorded time, actor/source, revision and correlation/reference. A customer identified by QR is not necessarily the payer; record both when different. Discounted sale, receipt, credit allocation, reward event and accounting voucher must share a traceable source without becoming duplicate sales. Corrections use linked reversing/amending events; balances must reproduce from their history.

Use half-open intervals for stock movements and transactions. Boundary measurements can support adjacent comparisons but are observations, not duplicate movements. Quantity signs and variance meanings follow sections 5.1–5.3. Monetary values use deterministic decimal arithmetic; no binary floating-point drift in balances. Never sum independent whole-shift declarations and channel ledger postings as separate receipts.

### 16.2 Verification scenarios

| Gate | Scenario | Required outcome |
|---|---|---|
| Core | Cash, UPI, card and customer credit explain one shift | Sales and accounted-for totals reconcile; old-debt receipts are separate |
| Core | Two employees have equal shortage and excess | Both exceptions remain visible despite zero aggregate difference |
| Core | Price changes mid-shift; boundary evidence is absent | Valuation flagged; no silently final exact value |
| Core | Returned test fuel, unreturned sample and receipt during shift | Correct distinct sale/outflow/stock effects |
| Core | Meter reset, CNG kg and overnight shift | Correct segments, units and interval attribution |
| Isolation | Foreign tenant, outlet, customer, media and PDF identifiers | Access denied on server, including exports and notifications |
| Fleet | Two concurrent QR requests exceed available funds/limit | Atomic policy prevents excess; reservations expire/recover safely |
| Fleet | Revoke driver/credential and replay an old request | No new fueling authority or duplicate financial event |
| Pricing | Percentage, flat and per-unit discount plus reversal | Net shift value and external accounting match original rule evidence |
| Loyalty | Retry purchase, concurrent redemption and refund after redemption | No duplicate points, negative unauthorized spend or lost exception |
| Offline | Restart offline device; reconnect after shift lock or role revoke | Draft preserved, one event accepted or actionable rejection |
| Settlement | Gross receipts settle next day net of fees/refund | No duplicate sale; gross/net and unmatched remainder explained |
| Accounting | External timeout after successful posting, then retry/backfill | One external voucher; uncertain outcome reconciled before retry |
| Reporting | Scope switches, stale outlet and changed signed-off source | Consistent totals/freshness; prior issued revision preserved |
| Delivery | Gantry load, partial delivery, return and second delivery | Conserved stock and exactly-once customer sales |
| Recovery | Restore database/media and recover queued work | Reproduced balances, evidence links and deduplication identities |

These are required acceptance scenarios, not reports of tests already run. Use isolated fixtures and provider sandboxes; representative field users must validate role tasks. P0 release requires applicable core, isolation and recovery gates; each P1/P2 module adds its associated gates.

### 16.3 Nonfunctional additions

Retain proposed NFR-01–NFR-12 with no performance or security certification implied. Add NFR-13 for atomic fleet reservation and loyalty redemption; NFR-14 for durable, bounded and observable connector/offline queues; NFR-15 for customer/media/export isolation; NFR-16 for localization parity and deterministic report arithmetic. Verify retries, concurrent requests, restarts and unauthorized scope in each relevant module.

Benchmark P1 using a proposed representative dataset of 10 outlets, 100 staff, 500 fleet accounts and 10,000 loyalty members, with a year of operating history. Confirm actual transaction volumes before setting capacity limits. Large exports run asynchronously with progress and controlled download access. Monitor queue age, provider error rate, unmatched settlements and stale outlet data in addition to page performance.

### 16.4 Decisions and traceability

Business defaults and owners are in BRD section 12.3. Before activation, decide QR authorization timing, reservation expiry, fleet due dates, discount tax mapping, reward liability/expiry, correction propagation, local-device retention and provider access. These decisions may be made during implementation planning; this document does not assert that customer configuration or external provider authorization already exists.

Traceability: FR-21 → BR-13/17; FR-22–23 → BR-08/11/17; FR-24 → BR-03/11/14; FR-25 → BR-12/17; FR-26 → BR-06/12/13; FR-27 → BR-14; FR-28 → BR-03/08; FR-29 → BR-04/05/15; FR-30 → BR-16; FR-31 → BR-10/13; FR-32 → BR-09/17. Existing FR-01–FR-20 retain their original mappings.

Reference evidence and source links are in BRD section 13. This specification deliberately defines clear rules where the reference product's screenshots and public descriptions leave behavior uncertain. Update implementation status only after source review and applicable acceptance evidence.


## 17 Interface direction — October 2026

Use an Apple-inspired visual language with crisp system typography, glass navigation, layered depth and restrained transitions across web and Android. The user-selected palette takes direction from Indian petrol pumps: orange, blue and white. Use blue for navigation and financial hierarchy, contrast-safe orange for primary actions, and white/light blue working surfaces. The station workspace must retain readable forms, tables and financial values; decorative 3D effects must not move input controls or obscure records.

- Present station summaries and the separate employee-shift, reading/payment and stock workflows prominently on the overview.
- Keep the station selector accessible on small screens. Use a bottom dock for frequent permitted tasks and a searchable modal menu for all permitted modules, with grouped sections, current-page indication, keyboard support and focus restoration.
- Use realistic, locally served station imagery and the established vector icon system. Create restrained depth with framed photos, layered surfaces and bounded shadows; avoid cartoon-like miniature scenes. Restrict pointer parallax to decoration and honor reduced-motion preferences.
- Keep controls recognizable, preserve visible focus and validation states, and maintain layout without horizontal page scrolling at phone/tablet sizes. Wide data tables may scroll within their own containers.
- Apply the visual system to public onboarding/sign-in and operational screens. Print output must omit decorative scenes and preserve legible records.
- Show actual seven-day net recorded sales by IST business date, with labeled axes, selectable daily values and a link to detailed analytics. Include retained historical sales and current readings without reposting either. Do not substitute decorative data for operational totals.
- Group reading capture into meter, payments and reference/evidence. Keep normally zero non-sale adjustments expandable. Show the remaining or excess payment amount as inputs change; any cash completion action must be explicit. Server transaction checks remain authoritative.
- Provide local search, nozzle filters and chronological/highest-sale sorting for reading history, plus labeled record cards on phones. Clearing filters must restore records without changing stored data.
- Show onboarding progress from real completed requirements, including workspace creation, and link the next incomplete step to its working section.
- Give the primary hero and selected navigation clear blue emphasis, with orange actions and warm/blue summary and shortcut surfaces. Keep long forms and tables calm and readable. Reserve photo space on phones so imagery cannot overlap text or controls, and clip image hover movement inside its frame.

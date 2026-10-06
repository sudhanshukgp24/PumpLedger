# Pump Ledger business requirements

Pump Ledger should turn the daily petrol pump shift into a complete, reviewable operating record. Employees capture what happened, managers verify the records and investigate differences, and owners review a clear report. The business benefit depends on records arriving promptly and people understanding their next action.

This is the business requirements document, version 1.1, dated 5 October 2026. Read it with the [product requirements](product-requirements.md). The original draft is preserved in [requirements-history/business-requirements-v1.0.md](requirements-history/business-requirements-v1.0.md).

This revision expands Pump Ledger into a fuel retail management product inspired by FuelSetu while preserving its evidence-led shift workflow. Pump Ledger is the working product name; branding remains undecided. FuelSetu supplies reference patterns, not implementation evidence, approved pricing or guaranteed outcomes. The supplied directory contains descriptions and screenshots, not application source code. All inherited statements about existing code or implementation are historical, unverified notes requiring a repository audit. Referenced README, acceptance plan and source files from the prior draft are not supplied here.

P0 means required for the operational pilot; P1 means the commercial expansion after pilot gates; P2 means a later optional module. Priorities specify intended delivery, not current availability.

## Approved operating-model change — 5 October 2026

Employee shifts are a staff-management capability: owners/managers schedule employees at a station and manage assignments independently of finance. A manager can post a nozzle reading at any time with the corresponding cash, digital and customer-credit amounts. The meter interval calculates sales, moves stock and creates accounting entries in the same accepted transaction. Employee shifts are not a prerequisite for sales entry or financial posting.

Payments must match the calculated sale, and credit limits and stock balances must pass validation before saving. Retries must not duplicate sales. Owner corrections require a reason, retain the original evidence and reverse prior postings. Earlier meter intervals are protected once newer readings depend on them.

The historical shift-centred handover/approval language below applies to existing combined records. For new records, independent readings and payment reconciliation replace shift-end financial handovers and mandatory shift sign-off. See the updated PRD product model for acceptance rules and permissions. Employee sales/fault attribution cannot be assumed from an interval spanning several schedules.

## 1 Business problem

The operator described a largely sequential process. An employee notes a nozzle's opening totalizer, works the shift, notes its closing totalizer and hands over cash, payment receipts and credit notes. A manager counts the money and enters records. Another employee measures underground tanks and passes those observations to the manager. The manager finally assembles the information and prepares the owner's report.

The user reports that completion can take days. This is qualitative discovery evidence; a baseline study has not measured the average delay. By the time a difference becomes visible, the employee may have left, slips may be difficult to locate and several later shifts may have added further differences.

The current application also presents an adoption problem. Many capabilities and numbers are visible before a new user understands the workflow. Renaming menus alone does not remove that problem. Each role needs a short sequence of actions, clear completion criteria and an understandable explanation of anything that needs checking.

| Business pain | Likely cause to validate | Consequence | Product response |
|---|---|---|---|
| Reports arrive late | Manager waits for several people and re-enters their records | Owner acts on old information | Capture evidence at its source and show pending work by shift |
| Differences are hard to explain | Fuel, payments and stock are maintained separately | Investigation requires reconstructing events | Link evidence by pump, shift, employee, nozzle, customer and time |
| Manager becomes a bottleneck | Preparation and review are concentrated in one role | Work accumulates around shift change | Staff submit; manager checks and corrects exceptions |
| Employees struggle with the app | Too much information and unfamiliar labels | Missed steps or incorrect entries | Own-task screens, familiar words, photos and clear status |
| Credit appears mixed with receipts | Cash, digital payments and udhaar are treated as one total | Cash and receivable expectations become misleading | Separate payment channels, customer debt and bank settlement |
| Stock appears more certain than it is | Old or differently timed measurements are compared as current | False shortages or late replenishment | Display source, timestamp, freshness and uncertainty |
| A balanced total hides problems | Employee shortages and excesses offset | Responsibility and causes remain unresolved | Review differences per employee before aggregate totals |

These are working causal explanations to validate during the pilot. A payment or stock difference is a signal to investigate; it does not establish theft, negligence or a recoverable employee debt.

## 2 Product purpose and positioning

The central promise is: **schedule station employees independently, then let managers record fuel sold and matching payments whenever needed, with traceable stock and accounting.**

The operational foundation has three work areas and one connected reporting layer:

1. **Fuel sold:** nozzle assignments, opening reference, closing reading, approved adjustments and resulting sale.
2. **Money and udhaar:** employee declarations, counted cash, recorded digital receipts, customer credit and differences.
3. **Tank stock:** timestamped dips or tank-screen observations, deliveries, expected stock and measured differences.
4. **Shift workspace and reports:** completion checks, investigations, approval and owner visibility across the three areas.

A nozzle totalizer measures cumulative fuel dispensed. An underground tank measurement estimates fuel remaining. They serve different purposes and must not be described as interchangeable “tank readings.” Petrol and diesel quantities use litres; CNG sales use kilograms. A common rupee summary can combine sale values, but a physical quantity total must preserve the units.

The first operational focus is one outlet completing shifts reliably. The target commercial product extends that foundation into multi-outlet oversight, fleet customer self-service, retail loyalty, accounting synchronization and optional fuel delivery operations. Tenant and outlet boundaries are P0 architecture requirements; consolidated multi-outlet workflows are P1. Features must remain role-specific so expansion does not crowd the attendant workflow.

## 3 Customers and users

The likely economic buyer is the pump owner or dealer. The manager is the principal day-to-day operator and adoption sponsor. Attendants and stock-measuring staff are essential users: the product fails if their work becomes harder or if the manager must reconstruct every submission.

| Persona | Context and need | Main job | Useful outcome |
|---|---|---|---|
| Nozzle attendant or DSM | Knows pump operations; digital literacy, literacy and language preference vary | Record the assigned nozzle and explain the shift's money | Complete a task without needing the whole dashboard |
| Tank measurement employee | Works with physical dips or tank screens | Record a trustworthy observation with the correct tank and time | Measurement reaches the manager without retyping paper |
| Pump manager | Supervises staff, cash and closing records | Check completeness, compare evidence and resolve exceptions | Finish review while the shift's people are available |
| Pump owner | Needs oversight and business control | Review unresolved issues, approve shifts and monitor credit/stock | Understand the situation without opening every record |
| Fleet customer administrator | Runs a transport or corporate account | Manage authorized vehicles, drivers, QR credentials, balances and statements | Explain every fueling event and control account usage |
| Retail loyalty customer | Fuels at participating stations | Identify with a loyalty QR, track points and redeem benefits | Understand available rewards and repeat-purchase value |
| Accountant | Needs ledgers and settlement evidence | Reconcile bank entries, credit, expenses and exports | Consistent operational and financial records |
| Implementation and support staff | Helps set up and operate the product | Configure and diagnose with controlled access | Resolve issues without undocumented data edits |

Tank measurement employee is a business responsibility, not currently a distinct application role. A staff-app manager and a main-application manager are separate authentication concepts. Implementation/support access is a proposed operational policy, not a current unrestricted role.

## 4 Business objectives and requirements

| ID | Requirement | Priority | Evidence of success |
|---|---|---|---|
| BR-01 | Reduce the time from shift end to a reviewable operating record | P0 | Closure latency and manager effort fall against a measured baseline |
| BR-02 | Account for every active nozzle using accepted evidence and explicit exceptions | P0 | No incomplete shift is represented as complete |
| BR-03 | Explain sales against cash, digital receipts and customer credit without double counting | P0 | Channel totals and employee differences reproduce from source records |
| BR-04 | Give each employee a clear sequence for their own shift work | P0 | Staff complete representative tasks with minimal assistance |
| BR-05 | Identify and retain differences while evidence is available | P0 | Every investigated difference has an owner, explanation and history |
| BR-06 | Give the owner a consolidated report with a trustworthy approval state | P0 | Report totals match the ledger; incomplete records remain visibly incomplete |
| BR-07 | Improve stock visibility using timestamped measurements and deliveries | P0 | Missing or stale stock evidence is visible and never silently treated as current |
| BR-08 | Improve follow-up on customer credit and payment settlements | P1 | Outstanding balances, ageing and unmatched settlements remain traceable |
| BR-09 | Preserve accountability and controlled correction | P0 | Changes identify actor, time, reason and affected records; closed periods are controlled |
| BR-10 | Establish a repeatable and economically supportable deployment | P1 | Setup effort, recurring cost, support effort and adoption are measured |
| BR-11 | Let fleet customers control and explain vehicle/driver fuel use through authorized QR transactions | P1 | Every accepted QR sale has a traceable account and authorization result |
| BR-12 | Encourage repeat retail business through transparent loyalty rewards | P1 | Earn, redemption, reversal and repeat visits are measurable without unapproved liabilities |
| BR-13 | Give owners consolidated oversight across authorized outlets | P1 | Aggregate figures reproduce from outlet records without mixing currencies, units or permissions |
| BR-14 | Reduce repeated accounting entry through controlled exports and connectors | P1 | Posted vouchers reconcile with source records; retries create no duplicates |
| BR-15 | Support staff during weak connectivity and in their working language | P0 manual fallback; P1 queued capture | No lost or falsely confirmed record; representative users complete localized tasks |
| BR-16 | Track optional bowser/delivery operations without duplicate stock or sales | P2 | Loading, transfer, delivery, invoicing and balances reconcile |
| BR-17 | Operate customer-facing services with controlled access and clear data policies | P0 foundation; P1 customer surfaces | Cross-customer access fails; customer exports and access removal are traceable |

Success targets are pilot hypotheses, not measured achievements or service commitments. Section 12 defines the measurement plan for this expanded scope.

## 5 Business scope

### 5.1 Core shift scope

Core scope includes pump/product/nozzle/tank/staff setup, assignment, opening references, reading capture and review, sales calculation, employee handover declarations, manager collection recording, customer credit, stock observations and deliveries, investigation notes, shift approval and a consolidated report. The primary navigation should follow these jobs.

Opening observations must preserve disagreement with the prior accepted reading. Manager corrections must not make original evidence disappear. A manager may record a handover for a staff member who cannot use the app, but the recording method and actor must remain visible.

### 5.2 Supporting capabilities

The previous draft reports bank statement import/matching, expenses, recurring expenses, fleet/OMC receivables, OMC invoices/payments, margins, profit reporting, recovery workflows, registers and Tally XML export in another repository. Their availability is unverified in this workspace. These should remain available through relevant work areas and reports. They do not all belong on an attendant's home screen.

Photo reading, WhatsApp ingestion and scheduled notifications are supporting channels. Their reliability and cost depend on configuration, provider behavior and field validation. A simulated local message or generated demo photo does not prove a live integration works.

### 5.3 Deferred or excluded from the first reliable release

Offline queued submission, customer self-service, loyalty, broader language coverage, live accounting connectors and immutable report revisions are proposed phased scope, not verified features. They are specified in the product requirements. Direct dispenser/ATG control, guaranteed live bank feeds, automatic root-cause attribution, automatic wage recovery, full payroll, e-invoicing and replacing a general accounting ERP remain excluded unless separately scoped. FuelSetu feature claims must not be copied as product guarantees.

CNG sales are supported in kilograms. CNG supply reconciliation requires a separate model for the outlet's actual pipeline or cascade arrangement. It must not inherit a liquid tank dip workflow.

## 6 Future operating process

| Stage | Responsible person | Required input | Result and handoff |
|---|---|---|---|
| Prepare | Manager | Active equipment, prices, shift times, employees | Assigned nozzles and known opening references |
| Start shift | Attendant | Observed assigned-nozzle totalizer | Opening observation; discrepancy sent for manager review |
| During shift | Attendant and manager | Receipts, credit details, interim handovers, tests and unusual events | Evidence recorded close to the event |
| Capture stock | Assigned measuring employee | Tank identity, actual measurement time and method | Timestamped stock evidence, independent of shift assumptions |
| End shift | Attendant | Closing readings and whole-shift money declaration | Submission ready for manager verification |
| Check money | Manager | Counted cash, digital records and customer credit | Recorded entries checked against the declaration |
| Investigate | Manager, with relevant employee | Missing records or differences | Corrected evidence or documented explanation; history retained |
| Review and approve | Owner under the present policy | Complete fuel records, handovers and resolved notes | Explicit sign-off with acknowledgement of remaining differences |
| Follow up | Manager and accountant | Credit balances, expected settlements and stock warnings | Collection, matching and replenishment work continues independently |

Shift completion is not synonymous with bank settlement. A card receipt can be accounted for operationally while its bank credit arrives later. Similarly, recording a credit sale explains the shift but leaves a customer receivable outstanding.

## 7 Business controls

1. **Evidence before certainty.** Missing, entered, awaiting review, accepted and approved are different states.
2. **Human ownership.** Extraction suggests a number; authorized people handle uncertainty and exceptions.
3. **Separate responsibilities.** Employee declaration, manager-recorded collection and owner sign-off have distinct meanings.
4. **Accountable corrections.** Preserve original evidence, author, reason and change history.
5. **Consistent arithmetic.** Reports and screens derive financial and physical quantities from the central ledger.
6. **Visible timing.** Keep event time, capture time, measurement time and review time distinguishable.
7. **No automatic blame.** Investigate mistakes, missing evidence, timing, measurement uncertainty and settlement delays before assigning a cause.
8. **Controlled exceptions.** Accepted differences must be explicit, attributable and available in later reports.

Current sign-off does not enforce a separate stock approval for each shift or an employee opening observation for every nozzle. These are business-policy decisions, not conditions that should be assumed to exist.

## 8 Commercial hypothesis and business case

The initial customer hypothesis is an Indian retail outlet where shifts, collections and stock measurements are assembled manually and the owner needs timely remote oversight. The discussion provides discovery evidence for one workflow; it is not a market-size study or proof that all outlets have the same needs.

The preferred commercial hypothesis is a recurring per-outlet subscription, inspired by FuelSetu, with transparent onboarding and optional provider usage charges. A complete core bundle should include shifts, stock, credit records, role access and reporting; optional advanced modules and connector operating costs require validation. This is proposed. No package, price, contract, discount or revenue forecast is approved. Validate willingness to pay with owners after demonstrating a completed shift and a credible support process.

Track the economics using measured inputs:

- Monthly labor capacity released = minutes saved per shift × shifts per month ÷ 60. Multiplying by an agreed hourly value gives a capacity value, not necessarily cash savings or headcount reduction.
- Monthly operating benefit = validated capacity value + demonstrably recovered revenue or avoided cost − incremental operating cost. Do not count an unexplained difference as recovered money.
- Monthly delivery cost per outlet = allocated hosting/database/storage + photo processing + messaging + support + payment/provider charges paid by the software business.
- Contribution per outlet = recognized subscription and recurring service revenue − variable delivery cost. Include onboarding effort when calculating customer payback.
- Customer payback = upfront adoption cost ÷ validated monthly net benefit, only when the denominator is positive.

Illustrative planning example only: saving 20 minutes across 90 shifts frees 30 hours per month. At an assumed ₹150 per hour this represents ₹4,500 of capacity value. Neither the time saving nor hourly value is a measured product result. Do not use this example as a sales guarantee.

The principal differentiation hypothesis is an understandable shift workflow for attendants, with timely evidence and an exception-focused manager review. A larger feature inventory alone is unlikely to solve the user's stated problem. Pilot interviews must test whether employees find it easier, managers finish sooner and owners trust the report.

## 9 Adoption and operating model

Before onboarding, record the outlet's shift boundaries, language needs, nozzle-to-tank map, products, units, prices, permitted adjustments, tank calibration, credit opening balances and staff responsibilities. Reconcile opening balances with the owner and preserve the source of the migration.

Training should use one actual task per role: an attendant submits a reading and handover; the manager checks a deliberately incorrect channel; the measuring employee records the correct tank and timestamp; the owner distinguishes a draft report from a signed-off report. Use teach-back rather than assuming that a demonstration means the person can repeat the task.

Run a parallel-record pilot before relying on the application as the daily operating record. Agree who responds to pending readings, who covers an absent manager and how paper or delayed records are entered after an outage. Keep a named business escalation contact and a technical incident contact. Response hours and support commitments remain to be agreed.

## 10 Risks and business dependencies

| Risk | Business effect | Required response | Proposed accountable role |
|---|---|---|---|
| Employees avoid the workflow | Manager still re-enters everything | Observe completion and simplify the highest-friction tasks | Product lead and manager |
| Incorrect accepted reading | Wrong sale and downstream differences | Benchmark real photos, review uncertainty, preserve corrections | Engineering and manager |
| Poor starting data | Every later report appears wrong | Validate setup and opening balances before pilot | Implementation lead and owner |
| Provider failure or weak connectivity | Evidence arrives late | Visible retry/failure, manual fallback and recovery routine | Engineering and manager |
| Excessive alerts | Important work is ignored | Prioritize by consequence, age and responsibility | Product lead |
| Assumed legal or provider rules | Incorrect deductions, fees or compliance claims | Obtain current specialist/provider validation before activation | Business sponsor |
| Expansion before core adoption | More screens recreate the original problem | Gate new modules on completed-shift usability | Product lead |
| Support costs exceed revenue | Commercial deployment is unsustainable | Measure support time and per-outlet operating costs | Business lead |

Regulatory thresholds, deductions, privacy duties, retention periods, bank fees and OMC procedures in older notes require current validation by appropriate owners. This document specifies the need for that validation; it does not certify those statements.

## 11 Business approval criteria

The sponsor should approve the core business scope only after the role responsibilities, sign-off authority, treatment of differences, stock measurement policy and pilot success measures are agreed. Pilot exit additionally requires trustworthy calculations, controlled corrections, a successful recovery exercise and observed completion of a full shift by the intended users.

A decision to proceed must identify remaining limitations and the person accepting them. A successful software build or a balanced demo shift is insufficient evidence of operational adoption or production readiness.


## 12 Expanded product strategy and release gates

| Phase | Business deliverable | Exit evidence |
|---|---|---|
| P0 operational pilot | Setup, attendant and supervisor workflows, owner sign-off, fuel/money/stock records, basic credit, period reports, audit and tenant isolation | Full representative shifts reconcile; corrections and outage fallback work; users complete tasks; backup restoration succeeds |
| P1 commercial platform | Fleet QR/self-service, multi-outlet dashboards, loyalty, approved discounts, accounting connector(s), settlement adapters, localized UI and scoped offline queue | Core pilot passes; customer isolation and ledger/reward invariants pass; connectors pass accountant/provider sandbox trials; support cost is measured |
| P2 optional delivery | Bowser transfers, orders, dispatch, delivery evidence and billing | Loading-to-delivery stock and financial balances reconcile; internal transfers never become duplicate sales |

P1 can ship in independent increments. Do not make the first pilot depend on every connector or loyalty feature. Android is the primary proposed field surface; responsive web supports owners, finance and customer self-service. Decide native versus installable web delivery through field testing; iOS is not a pilot dependency.

### 12.1 Success measurements

Measure a minimum seven operating days before the pilot where feasible, then compare at least fourteen pilot days. Record sample size and missing observations. Proposed targets to validate: at least 90% of shifts reviewable within 60 minutes of end; median manager preparation effort reduced by 30%; at least 90% of representative staff tasks completed without assistance after training. Financial reconciliation, tenant isolation and duplicate-post prevention are correctness gates, not averages.

For expansion, measure QR completion/failure rates, over-limit decisions, overdue receivables, customer statement disputes, repeat visits by comparable customer cohorts, points issued/redeemed/outstanding, unmatched settlement age, connector failure/backlog and per-outlet support effort. Compare loyalty outcomes with baseline cohorts; do not attribute every sales increase to rewards. No revenue-recovery target is approved.

### 12.2 Customer account and commercial policies

Fleet accounts must explicitly choose prepaid, postpaid or approved hybrid treatment. Advance funds, credit limits, debt and spendable balance are distinct. QR identifies an authorized customer/vehicle/driver; it is not a payment instrument. Station payments remain external to the product.

Retail rewards belong to a defined program and participating outlet network. Owners approve earning rates, redemption value, budget, expiry and promotion rules before launch. Cross-organization redemption is excluded initially. B2B discounts and retail rewards do not stack unless an approved rule permits it.

Accounting integration connects operational records to external books. It does not replace accountant review or establish tax compliance. Product-specific tax mappings and invoice formats need approved configuration; no universal fuel tax rate is assumed.

### 12.3 Outstanding business decisions

| Decision | Working default | Decision owner |
|---|---|---|
| Sign-off authority | Owner; supervisor verifies, optional scoped delegation later | Business sponsor |
| Fleet funding model | Separate prepaid and postpaid accounts; hybrid deferred | Owner and finance lead |
| QR over-limit policy | Block and require explicit online supervisor authorization | Owner |
| Loyalty network | One organization and its participating outlets | Business lead |
| Missing daily price | Display last known price with warning; prohibit final unpriced sale approval | Owner |
| Language rollout | English/Hindi pilot; Marathi, Tamil, Telugu after reviewed translations | Product lead |
| Accounting rollout | Reconciled export first, then one validated connector before adding another | Finance and engineering |
| Offline scope | Evidence drafts; no offline credit authorization or reward redemption | Product and business leads |
| Pricing | Per-outlet hypothesis; amount and contract terms undecided | Business lead |

These defaults let specifications progress; they are not approved commercial contracts. Record changes and migration impacts before activation.

## 13 Inspiration and evidence

Reviewed on 5 October 2026: all eight supplied PNG snapshots and fuelsetu.txt. The screenshots support distinct owner, supervisor, operator, fleet and loyalty experiences; stock capacity/testing/sales views; period reports and analytics. They do not prove calculation correctness, hardware automation or live integrations.

Public references: [FuelSetu website](https://fuelsetu.com/), [Android listing](https://play.google.com/store/apps/details?id=com.aariko.fuelsetu&hl=en_IN), [credit management](https://fuelsetu.com/fuel-credit-management-software), [inventory](https://fuelsetu.com/petrol-pump-inventory-management-software), [loyalty](https://fuelsetu.com/petrol-pump-loyalty-program-software), [Tally](https://fuelsetu.com/petrol-pump-software-with-tally), [accounting](https://fuelsetu.com/petrol-pump-accounting-software), [delivery](https://fuelsetu.com/fuel-delivery-management-software), [privacy](https://fuelsetu.com/privacy-policy).

Take inspiration from role-focused screens, shared operational records, customer transparency and per-outlet packaging. Create original branding, interface assets and implementation. Public inconsistencies about role count, prepaid versus credit balances, delivery maturity and privacy declarations are reasons to specify our own clear rules. Performance, security, certification and adoption claims require our own evidence.

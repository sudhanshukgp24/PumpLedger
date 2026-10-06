# Pump Ledger business requirements

Pump Ledger should turn the daily petrol pump shift into a complete, reviewable operating record. Employees capture what happened, managers verify the records and investigate differences, and owners review a clear report. The business benefit depends on records arriving promptly and people understanding their next action.

This is the business requirements document, version 1.0, dated 5 October 2026. Read it with the [status definitions and evidence limits](README.md), [product requirements](product-requirements.md) and [acceptance plan](acceptance-and-rollout.md).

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

The central promise is: **finish the shift with the records needed to explain fuel sold, money accounted for and stock observations, then show the owner what is ready and what remains unresolved.**

The product has three operational work areas and one connected reporting layer:

1. **Fuel sold:** nozzle assignments, opening reference, closing reading, approved adjustments and resulting sale.
2. **Money and udhaar:** employee declarations, counted cash, recorded digital receipts, customer credit and differences.
3. **Tank stock:** timestamped dips or tank-screen observations, deliveries, expected stock and measured differences.
4. **Shift workspace and reports:** completion checks, investigations, approval and owner visibility across the three areas.

A nozzle totalizer measures cumulative fuel dispensed. An underground tank measurement estimates fuel remaining. They serve different purposes and must not be described as interchangeable “tank readings.” Petrol and diesel quantities use litres; CNG sales use kilograms. A common rupee summary can combine sale values, but a physical quantity total must preserve the units.

The first operational focus is one outlet completing shifts reliably. The underlying organisation and pump structure can support multiple pumps, but cross-outlet reporting, support, permissions and operational readiness require separate validation.

## 3 Customers and users

The likely economic buyer is the pump owner or dealer. The manager is the principal day-to-day operator and adoption sponsor. Attendants and stock-measuring staff are essential users: the product fails if their work becomes harder or if the manager must reconstruct every submission.

| Persona | Context and need | Main job | Useful outcome |
|---|---|---|---|
| Nozzle attendant or DSM | Knows pump operations; digital literacy, literacy and language preference vary | Record the assigned nozzle and explain the shift's money | Complete a task without needing the whole dashboard |
| Tank measurement employee | Works with physical dips or tank screens | Record a trustworthy observation with the correct tank and time | Measurement reaches the manager without retyping paper |
| Pump manager | Supervises staff, cash and closing records | Check completeness, compare evidence and resolve exceptions | Finish review while the shift's people are available |
| Pump owner | Needs oversight and business control | Review unresolved issues, approve shifts and monitor credit/stock | Understand the situation without opening every record |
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

The [acceptance plan](acceptance-and-rollout.md) defines proposed KPI targets. Those targets are hypotheses for a pilot, not measured achievements or customer service commitments.

## 5 Business scope

### 5.1 Core shift scope

Core scope includes pump/product/nozzle/tank/staff setup, assignment, opening references, reading capture and review, sales calculation, employee handover declarations, manager collection recording, customer credit, stock observations and deliveries, investigation notes, shift approval and a consolidated report. The primary navigation should follow these jobs.

Opening observations must preserve disagreement with the prior accepted reading. Manager corrections must not make original evidence disappear. A manager may record a handover for a staff member who cannot use the app, but the recording method and actor must remain visible.

### 5.2 Supporting capabilities

The repository already contains bank statement import/matching, expenses, recurring expenses, fleet/OMC receivables, OMC invoices/payments, margins, profit reporting, recovery workflows, registers and Tally XML export. These should remain available through relevant work areas and reports. They do not all belong on an attendant's home screen.

Photo reading, WhatsApp ingestion and scheduled notifications are supporting channels. Their reliability and cost depend on configuration, provider behavior and field validation. A simulated local message or generated demo photo does not prove a live integration works.

### 5.3 Deferred or excluded from the first reliable release

Offline queued submission, audio instructions, broader regional-language coverage, direct dispenser/ATG control, guaranteed live bank feeds, automatic root-cause attribution, automatic wage recovery, full payroll, customer loyalty, e-invoicing, ERP replacement and immutable published report versions are not part of the presently verified core experience.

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

A possible commercial model is a recurring outlet subscription with separately priced onboarding and optional provider usage. This is proposed. No package, price, contract, discount or revenue forecast is approved. Validate willingness to pay with owners after demonstrating a completed shift and a credible support process.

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

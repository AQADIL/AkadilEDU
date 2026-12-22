# AkadilEDU | Project Plan, Requirements and Design

Assignment 2 • Software Engineering • Astana IT University

Akadil Alish, SE-2426 • Individual project • Supervisor: Elvira Aitmukhanbetova

## 1. Design position

Assignment 1 defines the problem, scope, baseline and success criteria. This report turns them into a design for one learning journey: a learner answers a question, the server records the attempt once, and Sana shows the next topic and practice action. The existing web and Telegram products keep separate records. The local Sana prototype provides a planner. Verified linking and shared progress remain planned integration work.

The first design decision concerns duplicate attempts and identity boundaries. The PoC passes deduplicated synthetic attempts to the existing Sana planner. A file-backed SQLite extension checks persistence across restarts. Production identity verification, shared storage deployment and live model inference remain planned work.

Submission basis: portfolio snapshot 7b25f1b063bb83c7c035fb63f67ffcbf38cc57cf. The report references Assignment 1 for its original problem and technology rationale. Proposed thresholds and estimates are planning decisions. The recorded PoC run is identified in docs/pa2/run-metadata.json.

## 2. Software requirements

Each requirement links to an acceptance test and a backlog item. The first release covers a reviewed subset of questions and linked test accounts.

### FR-01 · Link accounts

A learner can link a verified Web identity to a Telegram identity after a single-use, expiring challenge. Revoked links cannot read shared progress. Acceptance: AT-01.

### FR-02 · Record attempts

The server records a graded attempt once per server-issued event ID. An identical retry returns the existing result. Conflicting reuse is rejected. Acceptance: AT-02.

### FR-03 · Summarise topics

The system calculates attempt and error counts by lesson from accepted events for the linked learner. Acceptance: AT-03.

### FR-04 · Generate plan

Sana ranks up to five lessons using recent answers and shows the supporting counts and a valid lesson link. No evidence produces an unassessed state. Acceptance: AT-04.

### FR-05 · Select practice

For verified mapped items with at least five prior graded answers for the same skill, the predictor may select a follow-up question. Otherwise use the fixed rule and expose fallback status. Acceptance: AT-05.

### FR-06 · Refresh plan

After a new accepted attempt, the next plan reflects the updated history. Both linked channels read the same active plan. Acceptance: AT-06.

### NFR-01 · Authorisation

Every progress read and write checks the authenticated learner and active link on the server. All cross-learner requests are rejected. Acceptance: AT-07.

### NFR-02 · Privacy

Requests to the predictor omit names, emails and Telegram IDs. Public logs contain no raw credentials or learner identifiers. Acceptance: AT-08.

### NFR-03 · Recovery

A failed predictor call returns a rule-based plan within 15 seconds in the declared test environment; the last valid plan remains available. Acceptance: AT-09.

### NFR-04 · Performance

For 20 concurrent test users, p95 stored-progress read latency is below 2 seconds in a local database emulator on a machine with at least 4 CPU cores and 8 GiB RAM, after a one-minute warm-up and over five minutes of measurement. Acceptance: AT-10.

### Business rules

A challenge expires after five minutes and can be redeemed once. An event ID identifies one graded attempt globally. A new attempt receives a new ID even when the same question is repeated. Only published, accessible resources can be linked. The server determines the learner and correctness; clients cannot assert either.

## 3. Traceability and acceptance tests

The tests below are planned acceptance tests for the integrated release. The PoC covers a narrower event contract. Its 12 tests are recorded separately in Section 8.

| Test / requirement | Backlog | Conditions and expected result |
| --- | --- | --- |
| AT-01 / FR-01 | B-01 | Redeem a valid challenge, then replay it and try an expired one. Only the first redemption links the accounts. |
| AT-02 / FR-02 | B-02 | Submit the same event twice; reuse its ID with a changed result. One record remains; conflicting reuse fails. |
| AT-03 / FR-03 | B-02 | Submit two distinct graded attempts for one lesson. Counts match the two accepted events. |
| AT-04 / FR-04 | B-03 | Provide sparse and populated histories with accessible lessons. At most five topics appear; evidence and links match the catalogue. |
| AT-05 / FR-05 | B-03 | Provide mapped and unmapped candidates, then disable the predictor. Only mapped eligible questions use predictions; fallback is visible. |
| AT-06 / FR-06 | B-06 | Record an attempt on Web and read the plan through Telegram. Both views show the same plan version and updated counts. |
| AT-07 / NFR-01 | B-08 | Request another learner's progress and use a revoked link. Every request is denied without exposing records. |
| AT-08 / NFR-02 | B-08 | Inspect predictor payloads and logs after a plan request. No names, emails, raw tokens or Telegram IDs appear. |
| AT-09 / NFR-03 | B-09 | Stop the predictor during a plan request. A fallback is returned within 15 seconds and the prior plan is retained. |
| AT-10 / NFR-04 | B-11 | Run 20 concurrent progress readers for five minutes. Measured p95 is below 2 seconds; record errors and environment. |

## 4. Prioritised backlog

The B items break down the next integration phase. The board column links each item to an open follow-up issue. Several items share a parent issue. Closed earlier tickets retain their original history. Estimates are person-hours for one developer and include local verification.

Owner for all items is Akadil Alish. P0 is essential for the core scenario, P1 supports the release, and P2 is reserved contingency. B-14 is capacity held for a triggered response, not a feature commitment.

| ID / board | Priority | Requirements | Hours / dependencies | Acceptance |
| --- | --- | --- | --- | --- |
| B-01 AEDU-26 | P0 | FR-01 | 5 h / — | Verified link and revocation; AT-01. |
| B-02 AEDU-26 | P0 | FR-02, FR-03 | 5 h / B-01 | Atomic event storage and counts; AT-02/03. |
| B-03 AEDU-27 | P0 | FR-04, FR-05 | 4 h / B-02 | Plan and fallback contract; AT-04/05. |
| B-04 AEDU-28 | P0 | FR-02, NFR-01 | 4 h / B-02 | Integration test harness and fixtures; AT-02/07. |
| B-05 AEDU-27 | P1 | FR-04 | 7 h / B-03 | Web plan view opens accessible resources; AT-04. |
| B-06 AEDU-27 | P1 | FR-06 | 6 h / B-05 | Telegram reads active plan version; AT-06. |
| B-07 AEDU-23 | P1 | FR-02 | 4 h / B-02 | Restore isolated records and compare counts. |
| B-08 AEDU-28 | P0 | NFR-01, NFR-02 | 8 h / B-04 | Access and payload checks pass; AT-07/08. |
| B-09 AEDU-27 | P0 | NFR-03 | 3 h / B-03 | Timeout fallback and prior plan; AT-09. |
| B-10 AEDU-24 | P1 | FR-04, FR-06 | 6 h / B-06 | Consent and task observations recorded. |
| B-11 AEDU-28 | P1 | NFR-04 | 4 h / B-06 | Load report includes p95 and errors; AT-10. |
| B-12 AEDU-29 | P1 | All | 6 h / B-08, B-11 | Release evidence and reproduction guide. |
| B-13 AEDU-27 | P1 | FR-03, FR-05 | 4 h / B-03 | Review mappings and record coverage. |
| B-14 AEDU-29 | P2 | All | 6 h / Risk trigger | Reserved contingency for critical risk. |

## 5. Risk register

Probability is a planning estimate: 1 = 0.10, 2 = 0.30, 3 = 0.50, 4 = 0.70, 5 = 0.90. Impact ranks are 1 under 2 hours, 2 from 2–4, 3 over 4–8, 4 over 8–16 and 5 over 16 hours or a serious privacy incident. Scores multiply probability rank by impact. Scores 1–5 are low, 6–12 medium and 15–25 high. All risks are owned by Akadil Alish.

### R-01 · Duplicate or lost events

Cause: Retries or non-atomic writes. Consequence: Incorrect progress and plans. Probability: 3 / 0.50; impact: 5; rating: 15 high. Owner: Akadil Alish. Response: Mitigate with unique IDs and transactions; test retries. Trigger: count mismatch. Pause shared writes and reconcile events.

### R-02 · Incorrect account link

Cause: Unverified or replayed challenge. Consequence: Exposure of another learner's history. Probability: 2 / 0.30; impact: 5; rating: 10 medium. Owner: Akadil Alish. Response: Verify both identities, expire and revoke challenges. Trigger: replay or ownership failure. Disable linking and revoke affected links.

### R-03 · Sparse skill mappings

Cause: Few reviewed question labels. Consequence: Unreliable selection or limited coverage. Probability: 4 / 0.70; impact: 3; rating: 12 medium. Owner: Akadil Alish. Response: Review mappings and retain fixed selection. Trigger: fewer than five prior skill answers or unmapped item. Show limited evidence.

### R-04 · Model outage or cost

Cause: Local runtime failure or increased usage. Consequence: Delayed plans and compute expense. Probability: 2 / 0.30; impact: 4; rating: 8 medium. Owner: Akadil Alish. Response: Bound runtime and use rules on failure. Trigger: timeout or cost above budget. Disable prediction until reviewed.

### R-05 · Schedule overrun

Cause: Integration takes longer than estimated. Consequence: Midterm core flow may slip. Probability: 3 / 0.50; impact: 4; rating: 12 medium. Owner: Akadil Alish. Response: Prioritise the core path; reserve six hours. Trigger: B-02 exceeds seven hours. Defer optional prediction and use reserve.

### R-06 · Recovery failure

Cause: Backup or restore procedure is incomplete. Consequence: Loss of progress after an incident. Probability: 2 / 0.30; impact: 4; rating: 8 medium. Owner: Akadil Alish. Response: Restore into an isolated environment. Trigger: record counts differ. Stop release and repair the recovery procedure.

Financial exposure for R-04: assume 12 hours of extra recovery effort at a planning rate of KZT 5,000/hour. Estimated impact is KZT 60,000; expected exposure is 0.30 × 60,000 = KZT 18,000. The planning rate is KZT 5,000 per hour. Hosting and electricity are budgeted separately according to usage. For R-01, R-02, R-03, R-05 and R-06, direct costs depend on affected learner records, incident response and integration time. No defensible monetary estimate exists yet, so their impact is expressed in the hour bands above. Privacy harm in R-02 also cannot be reduced to a wage estimate.

## 6. Evaluation protocol

Freeze the tested commit, fixture version and environment before each run. Keep synthetic acceptance fixtures separate from learner data. Record test ID, input, expected result, actual result and evidence. The baseline selects the first eligible unseen question by fixed order. The proposed selector uses the same history, topics and catalogue, with a prediction only where a verified mapping and at least five prior graded answers for the same skill exist.

For AT-10, run the local database emulator and 20 concurrent synthetic readers for five minutes after a one-minute warm-up. Record machine specifications, emulator version, request count, errors and the 95th percentile of successful read latency. For AT-09, cap predictor wait at ten seconds and measure the full fallback response.

| Measure | Conditions and target | Evidence |
| --- | --- | --- |
| Event consistency | Repeat and reorder events; unique counts must match the fixture exactly. | AT-02/03, PoC output and later database tests. |
| Plan validity | Run 30 labelled synthetic profiles. Every displayed step must reference an accessible resource. | Compare both planners on identical profiles; log rejection and fallback. |
| Prediction | Held-out ASSISTments learners: accuracy ≥75%, ROC-AUC ≥0.80, Brier ≤0.17. | Record data hash, split, model version and metrics. Report local mapping coverage separately. |
| Usability | With consent, 3–5 learners find a weak topic and start practice. Target ≥80% without help. | Record counts, time and errors. Report sample size and uncertainty. |
| Security and latency | AT-07/08/10 on two test identities and 20 concurrent readers. | Record denials, payload inspection, p95 and errors. |

For prediction, split by learner into training, validation, calibration and test partitions. Use only prior answers as features; select parameters on validation and calibrate on separate learners. The earlier test cohort was inspected during development, so a repeat is a regression check. The ASSISTments benchmark does not establish UNT learning gains. An unaided follow-up is a future study requiring consent.

## 7. Architecture and decisions

The context view shows the proposed boundary. The identity service verifies Web credentials; Telegram identity proof must be checked by the server before a link becomes active. The optional predictor receives pseudonymous history only.

![Figure 1. System context and external services.](context.png)

The component view separates the server adapter, event service and planner. The database owns the active link and unique event record. The planner reads accepted events and returns resource IDs with reasons. The PoC implements only the in-process event contract and planner adapter.

![Figure 2. Proposed component interfaces and data flow.](components.png)

### Data and deployment boundaries

AccountLink stores learner ID, channel subject, verified time and revoked time. A unique index on (channel, subject) permits one active owner. LearningEvent stores event ID as a unique key, learner ID as a required reference, source, question ID, lesson ID, outcome and server time. Index (learner ID, server time) supports recent history. PlanVersion stores learner ID, evidence cutoff, ordered resource IDs and version; index (learner ID, version) supports the latest plan. Reject events for unknown questions and links that are revoked. Authorise every read on the server. Keep provider credentials in server configuration. Deploy changes through the existing reviewed release path; keep the PoC local.

Critical sequence: the Web client proves its identity and requests a short-lived link challenge. The Telegram adapter proves its channel subject, redeems the challenge once, and the server writes the active AccountLink. For a graded answer, the channel adapter authenticates the subject, grades against the server catalogue, assigns an event ID and writes LearningEvent under a unique constraint. A retry with the same payload returns duplicate; conflicting reuse is rejected. The planner reads accepted events for the linked learner and returns a plan version to either channel. The account-link and database steps remain to be implemented.

## ADR-01 · Atomic event recording

Issue: retries across channels can inflate progress (FR-02, FR-03, NFR-01). Evaluate correctness under retries, implementation effort and recovery. Options are client-side counters, a server ledger with unique IDs, or an asynchronous queue with deduplication.

Decision: use a server-owned ledger with an atomic uniqueness check and derived topic totals. Client counters are simple but cannot reliably resolve retries. A queue can absorb bursts but adds operations and does not remove the need for idempotency. The local PoC checks the contract; production transaction behaviour still needs testing. Consequences include extra storage and a migration plan for existing records.

## ADR-02 · Question selection and fallback

Issue: model predictions cover only verified mappings (FR-04, FR-05, NFR-03). Evaluate traceability, coverage, latency and operating cost. Options are fixed selection, model selection for all questions, or a hybrid with fixed fallback.

Decision: retain the visible topic rule and use predicted probability near 0.7 only for eligible mapped questions. Fixed selection is cheap and covers sparse histories. Universal model selection would require mappings we do not yet have. The hybrid adds monitoring and inference cost. Record fallback reasons and review mappings before expanding coverage.

### Standards applicability

ISO/IEC/IEEE 29148:2018 informs the requirement IDs, observable conditions and acceptance tests in Sections 2–3. Its traceability practice is reflected in the links from FR/NFR IDs to B items, AT tests and components. ISO/IEC/IEEE 42010:2022 informs the architecture description in Section 7: the context view addresses system boundaries and external actors; the component view addresses event consistency, identity and plan generation; ADRs record rationale and consequences. These are selected applications of guidance, not a claim of certification. Kazakhstan’s Law on Personal Data and Their Protection is relevant to identifiable learner records, especially identity links, consent, access and retention. For a live pilot, review consent, access and retention procedures with the supervisor.

### Interface contract

POST /learning/events accepts a server-graded event ID, question ID and outcome from a trusted adapter. It returns accepted or duplicate, or rejects a conflict. GET /learning/plan returns a version, evidence cutoff and up to five topic actions for the authenticated linked learner. These routes are proposed interfaces. The thin HTTP fixture adapter calls the event and planner functions. A SQLite adapter persists events locally. Production identity verification and shared storage deployment remain planned.

### Design trace

| Component | Requirements | Verification |
| --- | --- | --- |
| Server adapter and link store | FR-01, NFR-01 | B-01 / AT-01; B-08 / AT-07 |
| Event service and ledger | FR-02, FR-03 | B-02 / AT-02, AT-03 |
| Planner and predictor | FR-04, FR-05, NFR-03 | B-03 / AT-04, AT-05; B-09 / AT-09 |
| Channel views and read API | FR-06, NFR-04 | B-06 / AT-06; B-11 / AT-10 |
| Predictor payload filter | NFR-02 | B-08 / AT-08 |

## 8. PoC and initial implementation

Technical question: can identical retries be counted once while conflicting IDs and unauthorised identities are rejected? The protocol is in docs/pa2/poc-protocol.md. The executable code is in research/pa2. It uses synthetic trusted principals and server-graded outcomes, then calls the existing Sana buildPlan function. The Sana modules in the repository come from the portfolio commit.

The exploratory run preceded the recorded protocol. The HTTP and SQLite extensions were added later. The recorded run reproduces these cases. All 12 automated tests passed. The demo submitted a duplicate Web event and a distinct Telegram event. The ledger retained two attempts and Sana ranked Fractions first. HTTP tests checked shared plans and learner isolation. The SQLite tests closed and reopened a file database, checked duplicate and conflicting writes through two connections, and read a plan after a service restart. Output is in docs/pa2/test-run.txt and demo-output.json. File hashes and runtime are in run-metadata.json.

The HTTP fixture grades answers and passes accepted events to Sana. The SQLite adapter uses a unique event key and a single insert to prevent duplicate records. It stores events in a file and reads them after reopening. The fixture uses synthetic tokens and links. Production identity checks, shared storage, model inference and concurrent load testing remain part of the integration phase. The two-connection test exercises sequential writes and does not measure simultaneous requests.

Reproduce from the package root using Node.js 24 or later. Run node --test research/pa2/*.test.mjs, then node research/pa2/demo.mjs. The HTTP test binds only to local loopback; no external network or private credentials are required.

## 9. Effort and schedule

The course workload is 150 hours. The plan allocates 78 hours to earlier project work and course activities. The next integration phase is estimated at 72 person-hours, including a six-hour contingency. One developer owns the schedule and includes testing and documentation in each estimate.

| Week | Work and dependencies | Hours |
| --- | --- | --- |
| 5 | B-01 → B-02 → B-03; B-04 verifies the event contract. Demonstrate one linked test-account flow. | 18 |
| 6 | B-05 → B-06; B-07 checks recovery and B-09 adds fallback. CI and peer code review gate the tagged release. Tag the integrated priority release. | 20 |
| 7–8 | B-08 security, B-10 learner pilot, B-11 load test, B-13 mapping review. | 22 |
| 9–10 | B-12 release documentation and evidence, B-14 contingency if triggered. | 12 |
| Total | One developer; hours include testing and documentation. | 72 |

### Week 5 sprint

Goal: demonstrate a linked test account recording one attempt and receiving a refreshed plan. Akadil Alish owns all four tasks. B-01 (5 h) verifies the challenge, B-02 (5 h) records unique events, B-03 (4 h) connects the planner, and B-04 (4 h) runs the acceptance harness. Review AT-01 to AT-05 and record the release commit. Real production rollout is deferred.

### Critical contingency

If B-02 exceeds seven hours or duplicate counts persist, activate R-01 and use up to six reserved hours. Freeze cross-channel writes, keep channel histories separate and demonstrate the local Sana path with labelled test data. This reduces the Midterm scope and postpones shared progress. No additional paid service is assumed. Reassess the schedule and record the decision on the board.

## 10. Evidence and submission

The repository contains the PoC, test output, source hashes, protocol and design report. The backlog breakdown is in docs/pa2/backlog.json. On 22 December 2026, AEDU-12, 13, 14, 15, 17, 18, 21 and 22 were marked Done following the owner’s completion update. These historical tickets retain their original scope. The 72 hours in Section 9 cover the next integration phase. AEDU-26 tracks durable storage and identity integration, AEDU-27 covers the planner and channel views, AEDU-28 covers integrated verification, and AEDU-29 covers release evidence. AEDU-23 and AEDU-24 track recovery and the learner pilot. AEDU-25 records PA2 publication. The local PoC demonstrates the event contract with synthetic identities and a file-backed SQLite extension.

Web repository: https://github.com/AQADIL/AkadilEDU

Telegram repository: https://github.com/AQADIL/AkadilEDU-PRIME

Board: https://akadiledu-diploma.youtrack.cloud/agiles/204-1/218-1

Base version: https://github.com/AQADIL/AkadilEDU/tree/7b25f1b063bb83c7c035fb63f67ffcbf38cc57cf

Individual contribution: Akadil Alish owns the project and its design decisions. The OpenAI assistant helped draft the report and develop the isolated PoC and tests. The design review covers the decisions, traceability and PoC reproduction. The PA2 design, code and test evidence are maintained on the pa2-design branch of the Web repository.

### AI Use Statement

The OpenAI assistant suggested design ideas, helped draft the requirements, plan and PoC tests, and checked English spelling and punctuation. I take responsibility for the final report and its explanation during the review. Key prompts are recorded in docs/ai-log.md.

### References

Node.js, SQLite API. https://nodejs.org/docs/latest-v24.x/api/sqlite.html

ISO/IEC/IEEE 29148:2018, Requirements engineering. https://www.iso.org/standard/72089.html

ISO/IEC/IEEE 42010:2022, Architecture description. https://www.iso.org/standard/74393.html

Republic of Kazakhstan, Law on Personal Data and Their Protection. https://old.adilet.zan.kz/eng/docs/Z1300000094

Assignment 1, Problem Definition and Related Work, AkadilEDU, course report. Refer to the submitted PA1 for scope and baseline.

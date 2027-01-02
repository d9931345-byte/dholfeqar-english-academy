# Institute gap-closure register — 2027-01-01

Branch: `feature/future-generation-institute-private`

Status: engineering review and branch-only work. This document does not authorize or perform production SQL, merge, or deployment.

## Verified implementation boundary

The repository contains the four Institute page shells, student and teacher entry flows, manager application UI, teacher provisioning Edge Function source, several review-only SQL designs, and financial UI/RPC drafts. The canonical membership and academic organization designs are not deployed. A dashboard that queries a proposed table is not considered operational until the table, grants, RLS, and end-to-end tests exist.

## Release blockers — in dependency order

### A. Consolidate the database foundation
- [ ] Produce one ordered migration set, not several overlapping review scripts.
- [ ] Reconcile all references to canonical `institute_memberships` and `institute_student_subjects`; remove obsolete `*_proposed` names where they conflict with canonical objects.
- [ ] Add and review guardian membership provisioning and manager-verified guardian-to-student links, including revocation and audit history.
- [ ] Add employee membership/provisioning only if employee login is part of the first release.
- [ ] Reconcile teacher identity, membership, roster projection, class/subject assignments, attendance, assessment, finance and reporting objects into a single dependency order.
- [ ] Verify every SECURITY DEFINER function owner, fixed search_path, EXECUTE ACL, manager check, and concurrency invariant.

### B. Academic operations
- [ ] Complete student and teacher scoped SELECT policies for memberships, classes, assignments and roster.
- [ ] Add attendance sessions and per-student attendance records. Only the assigned teacher for that subject/class may record attendance; manager can review/correct with audit.
- [ ] Add timetable/session management with class, subject, assigned teacher, room, start/end, and academic-year validation. Prevent conflicting teacher/class bookings.
- [ ] Complete assessment publishing, grading, correction-with-reason audit, and student/verified-parent read views.
- [ ] Complete teacher notes with manager visibility and verified-parent visibility; no teacher access to guardian contact/address data.
- [ ] Ensure student and parent dashboards display confirmed assignments, not pending teacher preferences.

### C. Guardian and parent
- [ ] Implement guardian login/identity and canonical guardian membership.
- [ ] Manager verifies each child link using a controlled workflow; pending/revoked links expose no student information.
- [ ] Allow one guardian to link multiple children and multiple verified guardians per child if manager approves.
- [ ] Parent dashboard reads only verified children, including attendance, grades, timetable, teacher notes, fees and receipts.
- [ ] Add portal entry point only after authentication and link checks are live.

### D. Finance
- [ ] Reconcile fee issuance to confirmed active subject-teacher assignments.
- [ ] Complete audited credit application, manual allocation if retained, and reversal/correction entries; never delete posted financial events.
- [ ] Define and post an approved opening cash balance before treating the cash ledger as a real cash balance.
- [ ] Confirm monthly reporting timezone and period boundaries.
- [ ] Keep Mastercard as manager-verified manual reference only; do not imply gateway integration.
- [ ] Verify receipt and payout print layouts on the actual printer. Browser print is not silent thermal printing.
- [ ] Run isolated transaction tests for FIFO, rounding, 60/40 split, credit, retries, concurrent receipts, payouts, expenses, payroll and reconciliation.

### E. Security and acceptance
- [ ] Run policy tests as anon, unrelated authenticated user, Student A/B, Teacher A/B, Guardian A/B, and manager.
- [ ] Verify no teacher can read application records, guardian phone, home address, financial records belonging to another teacher, or another teacher's roster.
- [ ] Verify student A cannot read student B's records and guardian A cannot read unlinked/revoked child records.
- [ ] Verify manager actions are atomic, idempotent where appropriate, and audited.
- [ ] Run browser tests on iPhone and desktop for each role, including expired sessions and denied access.
- [ ] Review exact migration files with the manager before any production execution.

## UI integration status from source review

| Area | Current source status | Required completion |
|---|---|---|
| Manager | Application and teacher-request sections exist; several modules target future tables | Connect every module only after schema/RLS and test pass |
| Teacher | Login and first-password-change flow exist; roster/finance query proposed views; other modules are placeholders | Live scoped roster, timetable, attendance, assessments, notes and finance |
| Student | Membership and finance queries exist; profile, subjects, class, attendance, grades are placeholders | Live own-membership view and all academic modules |
| Parent | Authenticated verified-child list and published results; attendance and shareable notes panels now call scoped RPCs | Still needs guardian timetable/finance/receipt read models, parent-specific end-to-end integration, and backend consolidation |
| Portal | Student and teacher routes exist; parent route intentionally absent | Add parent entry after backend security is ready |

## Financial invariants to preserve

- Teacher share: 60%.
- Institute share: 40%.
- Institute expenses are deducted from the Institute's 40% only.
- Cash and Mastercard manual verification remain separate methods.
- Default teacher salary is 250,000 IQD and manager-adjustable; historical payroll snapshots must not be rewritten.
- No payment gateway is assumed.

## Latest branch-only work — 2027-01-01\n\n- Added `docs/institute-group-assessments-security-pgtap-spec.md` covering synthetic role fixtures, teacher-of-record transfer behavior, grade/attendance audit, guardian privacy, and RPC hardening. It is a specification only; execution is deferred to the project-wide test phase at the owner's request.\n- Added `docs/sql/institute-group-timetable-audit-v2-review.sql`: reschedule/cancel operations append audit events in the same transaction, with manager-only bounded audit reader. Review-only SQL; no database execution.\n- Extended `institute-parent.html` with child-specific attendance and shareable teacher-note panels using `institute_list_group_attendance_v2` and `institute_list_student_notes_v2`, alongside the existing published-results view. These panels depend on the review RPCs being consolidated and deployed later; they are not live-ready today.\n\n## Release decision

The Institute is not yet production-ready. The work may continue on this branch, but no SQL is run against the production Supabase project, no merge to `main`, and no production deploy occurs until the exact migration and test evidence are reviewed and explicitly approved.


## Teacher portal integration — 2027-01-01

The teacher portal UI now includes:
- Teacher-scoped timetable listing through `institute_list_timetable_v2`.
- Session attendance overview through `institute_list_group_attendance_v2`; NULL attendance is displayed as not recorded, not absent.
- Teacher note creation through `institute_save_teacher_note_v2`, restricted to a current active student-subject assignment, with manager-only or student/verified-guardian visibility.
- Teacher note reading through `institute_list_teacher_notes_v2`, filtered to the selected student's current assignment in the UI.

These are UI integrations against review-only RPC definitions. They are not live-ready until the dependent SQL is consolidated, reviewed, explicitly approved, and applied; no tests were run in this work batch. Teacher attendance marking/correction UI, safe student profile/subject detail projection, and finance read-model verification remain open.

## Teacher attendance correction UI — 2027-01-01

- The teacher attendance read RPC review now includes `attendance_record_id` for existing attendance rows while retaining the same role-scoped query and date bounds.
- The teacher portal now displays a correction control only when a record already exists. The teacher must supply a reason; the UI calls `institute_correct_group_attendance_v2` and refreshes the attendance view after success.
- Review-only dependency: the read RPC and correction RPC must be included together in the consolidated migration, with the v2 attendance table/FK and audit table in place.
- No SQL was executed and no tests were run, per the agreed deferred test phase. This is branch-only code, not a live feature.

## Student academic profile and subjects — 2027-01-01

- Added review-only `institute_get_my_academic_profile_v2()` returning only the authenticated student's approved membership, application-backed name/school/stage/gender/branch, current class, and active subject/teacher assignments.
- The RPC is SECURITY DEFINER with an empty search_path, checks `auth.uid()`, filters to the caller's approved student membership and approved application, and grants execution only to authenticated users.
- Student portal profile and subject cards now use this RPC instead of placeholder text. Subject rows are scoped to the selected latest academic-year membership.
- The RPC intentionally does not expose home address, student/guardian phone numbers, or raw application JSON.
- Review-only SQL dependency; not executed. UI is integrated in the feature branch and awaits consolidated migration plus the later comprehensive test phase.

## Guardian timetable and finance panels — 2027-01-01

- Extended the role-scoped timetable read RPC with an optional student-membership filter. A guardian can now request sessions for one selected child; the server still requires an active verified guardian link.
- Added the guardian timetable panel, showing subject, class, date, teacher, time, and room for the selected child.
- Added review-only guardian finance RPCs for monthly fee summary and receipts. Both verify the current authenticated guardian against a live verified link on every call.
- The finance summary exposes monthly due/paid/remaining totals and student credit only. The receipt reader exposes receipt number, amount, method, time, and external reference. It does not expose teacher earnings, institute cash, expenses, payroll, or audit records.
- Added the matching guardian finance and receipts UI.
- Review-only SQL; no SQL was executed and no tests were run. The panels are integrated on the feature branch and remain gated on migration consolidation and the deferred comprehensive test phase.

## Manager application privacy boundary — 2027-01-01

- Added review-only `institute_list_manager_applications_v2(p_status,p_limit)`, a bounded SECURITY DEFINER read model with a fixed empty search path and explicit manager authorization. It returns only the application fields needed by the manager's application and accepted-student panels.
- Updated the manager UI's application and accepted-student loaders to use this RPC rather than issuing direct client SELECT queries against the sensitive `institute_applications` table.
- This is a branch-only integration. The RPC is in `docs/sql/institute-manager-application-read-v2-review.sql`; it has not been executed, consolidated, or deployed. No tests were run, per the deferred comprehensive test phase.
- Remaining manager privacy review: replace or confirm all direct table reads for metrics, teacher/class/assignment directories and finance against the final RLS model; ensure all manager write paths are manager-authorized at the database boundary.

- Added `institute_get_manager_dashboard_metrics_v2()` as a bounded manager-only SECURITY DEFINER RPC and changed the overview counters to use it, removing direct application-table count queries from the browser. Review SQL: `docs/sql/institute-manager-dashboard-metrics-v2-review.sql`. Not executed or tested.

## Branch-aware class management — 2027-01-01

- Added the Sixth Preparatory branch selector (Scientific/Literary) to the manager's class creation form. It is required for Sixth Preparatory and disabled/cleared for Third Intermediate, whose branch remains NULL.
- Class creation now persists the branch value. Class listing includes the branch label, and student allocation only offers active classes matching the student's academic year, stage, gender, and branch.
- This aligns the UI with the academic schema constraint that Sixth Preparatory classes require a branch and Third Intermediate classes must not have one.
- Branch-only source integration; no tests were run and no SQL was executed or deployed. Capacity/status writes and assignment reads still depend on the final approved RLS/RPC model and remain in the final security review.

## Manager class lifecycle and teacher-history safeguards — 2027-01-01

- Added review-only manager RPCs for class listing with current enrollment counts, class creation, capacity changes, and class activation/deactivation. Each RPC checks the authenticated manager explicitly; capacity changes lock the class row and reject a capacity below current enrollment.
- Added idempotent subject catalogue seeding for the seven approved subjects across Sixth Preparatory and Third Intermediate.
- Updated the manager class panel to use the manager-scoped read model and guarded RPCs instead of separate per-class count queries and direct class writes.
- Tightened the teacher directory UI: manager edits the teacher's name without changing their single-subject identity; destructive teacher deletion was removed so historical assignments and assessment teacher-of-record references are not put at risk. Deactivation remains available.
- Review SQL: `docs/sql/institute-manager-class-management-v2-review.sql`. Not executed, consolidated, or deployed. No tests were run.

## Manager identity and guardian-link oversight — 2027-01-01

- Added manager-only bounded read RPCs for teacher account mappings and guardian-to-student link requests. Both use SECURITY DEFINER, fixed empty search_path, explicit manager authorization, bounded results, and authenticated-only EXECUTE grants.
- Changed the teacher account list to use the manager read RPC and changed account linking to call the existing manager-only `institute_link_teacher_account` RPC rather than inserting directly into the mapping table from the browser.
- Added a manager panel to review guardian-link requests, verify or reject pending requests, and revoke a previously verified link with a required reason. The UI reads only the manager-scoped RPC projection; the existing review/revoke RPCs remain the only write paths.
- Review SQL: `docs/sql/institute-manager-identity-oversight-v2-review.sql`. Depends on the guardian-link table and canonical membership/application tables from the foundation review.
- This remains branch-only. SQL has not been consolidated, executed, or deployed; no tests were run.

## Manager finance read and payroll setup hardening — 2027-01-01

- Added manager-only finance read RPCs for dashboard totals, the latest 24 monthly summaries, and student/teacher selector options. Updated the manager UI to use these scoped RPCs instead of direct browser reads from finance views and membership/application joins.
- Added manager-only RPCs for creating employees and freezing monthly payroll entitlements. Updated the employee and payroll-period forms to call these RPCs rather than writing directly to finance tables from the browser.
- Existing receipt, teacher payout, expense and payroll payment posting continue to use their atomic finance RPCs. Mastercard remains manual external verification; no payment gateway is implied.
- Review SQL files: `docs/sql/institute-manager-finance-read-v2-review.sql` and `docs/sql/institute-manager-payroll-setup-v2-review.sql`.
- These are branch-only integrations against review schema. They have not been consolidated, executed, deployed, or tested. Finance balances must not be treated as production figures until the approved migration and reconciliation tests are complete.

## Receipt and payroll history projections — 2027-01-01

- Added manager-only read projections for receipt history (including student name) and payroll periods (including frozen entitlement, paid and remaining amounts).
- Updated receipt and payroll history panels to use these scoped RPCs rather than joining sensitive application/membership and payroll tables in the browser.
- Extended the manager finance option projection to include active employees, including employees with no payroll period yet, so the first monthly entitlement can be created.
- Review SQL: `docs/sql/institute-manager-receipts-payroll-read-v2-review.sql` and `docs/sql/institute-manager-finance-options-employees-v2-review.sql`.
- No tests or production SQL were run. All functions remain review-only and must be reconciled into the final dependency-ordered migration.


## Manager expense history UI — 2027-01-01

- [x] Added a bounded manager-only expense history read RPC review artifact.
- [x] Integrated the expense history list and refresh action into the manager expenses panel.
- [x] Refresh history after a successful expense posting.
- [ ] Include the RPC in the consolidated, ordered migration and verify manager-only ACL/RLS behavior.
- [ ] Verify the expense-posting RPC, institute 40% limit, cash/Mastercard balance controls, and rollback behavior in the deferred isolated test phase.
- UI and SQL remain branch-only/review-only; no production SQL or deployment has occurred.


## Teacher 60% allocation and financial reversals — 2027-01-01

- [x] Reviewed the fee-item and receipt-allocation source: each fee item snapshots one assigned teacher; only the actual received allocation for that subject creates that teacher's 60% earning.
- [x] Confirmed the Institute receives the remaining 40% of the same allocation, with whole-IQD rounding reconciled to the Institute remainder.
- [x] Added a reversal design specification covering receipts, expenses, payouts, payroll, append-only audit and transaction safety.
- [ ] Implement and test reversal RPCs only after the teacher payout recovery/offset policy is resolved and included in the consolidated migration.
- No production SQL or deployment was performed.


## Teacher signed payout acknowledgement — 2027-01-01

- [x] Added `docs/institute-teacher-payout-acknowledgement-workflow-review.md` defining a two-stage workflow: prepare/print a uniquely numbered voucher, obtain the teacher's handwritten signature and actual receipt date, then manager-confirm and post the payout atomically.
- [x] Specified that unsigned drafts do not reduce teacher balances or appear as paid; final confirmation alone creates payout allocations and the cash/Mastercard ledger outflow.
- [x] Replaced the immediate post-then-print flow with draft, print/reprint, cancel-with-reason, and signed-confirmation UI integration.
- [ ] Reconcile voucher schema and payout table/account mapping columns before migration consolidation; run the listed transaction/security tests in the deferred comprehensive test phase.
- The manager UI integration is branch-only and depends on review-only SQL; it is not active in production.

- [x] Added review-only `docs/sql/institute-teacher-payout-acknowledgement-v2-review.sql` with voucher draft, manager voucher list, cancellation, and signed-confirmation RPCs; only confirmation creates the payout, allocations, cash-ledger outflow, and audit event.
- [ ] Resolve account-level concurrency locking shared with expenses/payroll and reconcile all writer RPCs before treating the balance check as safe.
- [x] Replaced the manager UI handler with draft/print/confirm/cancel UI; only signed-confirmed payouts are posted.


### Teacher payout shared-ledger lock — 2027-01-01

- [x] Reused the existing finance outflow advisory lock in both signed-voucher prepare and confirm balance checks: `geel_future_institute_share_spend`.
- [x] Confirmed by static source inspection that the existing legacy teacher payout, expense, and payroll payment RPCs already use the same key.
- [ ] Preserve the lock in the consolidated migration and every future outflow/reversal writer; verify concurrent payout/expense/payroll contention in the deferred comprehensive test phase.
- SQL remains review-only; no production execution, merge, deployment, or tests were performed.


### Signed teacher payout manager UI — 2027-01-01

- [x] Replaced the old post-then-print payout form with a draft-voucher prepare call; draft creation does not create a payout or cash-ledger movement.
- [x] Added voucher list, reprint, cancel-with-reason, and signed-confirmation UI. Confirmation requires a date and manager attestation that the paper voucher is signed.
- [x] Manager totals refresh only after the signed-confirmation RPC succeeds; the payout form no longer invokes the legacy immediate-post RPC.
- [ ] Reconcile SQL column names and migration dependencies; verify printer layout, reprint semantics, and actual receipt-date handling.
- [ ] Run security and concurrent finance tests in the deferred comprehensive test phase.
- Branch-only UI integration; review SQL is not deployed and no production behavior is active.


### Teacher payout voucher reprint correction — 2027-01-01

- [x] Reprints now display the actual voucher state, including a clear cancelled/invalid label.
- [x] Paid reprints display the recorded teacher receipt date.
- [x] Cancelled reprints no longer contain an acknowledgement-of-receipt statement or signature fields.
- [ ] Verify print output on the target printer during the deferred comprehensive test phase.
- Branch-only UI correction; no SQL execution, merge, or deployment.


### Static payout integration check — 2027-01-01

- [x] Confirmed the manager payout form no longer calls the legacy immediate-post RPC `institute_pay_teacher`.
- [x] Confirmed exactly one call site each for voucher prepare, signed confirmation, cancellation, and manager voucher listing in the manager script.
- [x] Confirmed the page references the refreshed `institute.js?v=26` asset.
- [ ] Runtime, printer, database security, idempotency and concurrency tests remain deferred to the comprehensive final test phase.
- Static source inspection only; no database calls, SQL execution, merge or deployment.


### Legacy teacher payout RPC retirement — 2027-01-01

- [x] Static review identified that the legacy immediate-post `institute_pay_teacher()` RPC remains granted to authenticated clients despite removal from the manager UI.
- [x] Added a review-only ACL hardening SQL artifact revoking client execution of that legacy RPC while preserving authenticated access to the signed-voucher workflow RPCs.
- [ ] Verify no other supported client depends on the legacy RPC and confirm effective ACLs in the deferred isolated test phase.
- [ ] Include the revocation after both legacy and signed-voucher function definitions in the final dependency-ordered migration.
- No production SQL, merge, deployment or tests were performed.

## Branch progress — 2027-01-02

- [x] Added `institute-student.html` as a student-portal structure shell. It deliberately exposes no student data and has no active login or write actions.
- [x] Added `institute-parent.html` as a guardian-portal structure shell. It explicitly reserves visibility for manager-verified child links and exposes no child data.
- [ ] These two files are UI structure only, not operational portals. Authentication, role checks, verified guardian links, RLS, and scoped read APIs remain release blockers.
- [ ] Teacher page remains a minimal authenticated roster view; timetable, attendance, assessment, notes, and teacher finance are not yet operational.
- [ ] Registration currently contains hard-coded sample teacher names marked as test data. This is a known blocker: do not treat those names as real staff or approve production registration against them. The registration endpoint source and authoritative teacher-list API were not found in the current branch tree, so the form must not be silently rewritten against an assumed contract.
- [ ] Manager UI references multiple review-only RPCs and future tables. Do not claim those panels are live until their definitions, grants, RLS, and transaction behavior are consolidated and verified.
- [ ] No database migration was applied, no production data was changed, no tests were run, and no deployment or merge was performed in this work batch.
- [x] Removed all hard-coded sample teacher names and the `test_teacher` marker from the public registration form. Subject selection remains visible, but submission is safely paused until an authoritative real-teacher directory is connected; no fake teacher can be selected or submitted.


## Student register matrix — 2027-01-02

- Added a manager-facing, horizontally scrollable student register matrix with one row per approved active institute membership.
- The matrix displays the student's name, fixed academic section, and the seven agreed subject columns (Physics, Chemistry, English, Biology, Islamic Education, Mathematics, Arabic).
- Each selected subject cell displays the currently active assigned teacher when available; it clearly distinguishes a selected subject awaiting manager assignment from a subject the student did not select.
- The existing per-student teacher assignment controls and assignment-history display remain available below the matrix.
- This is a branch-only UI improvement. It reads the same manager-approved application, membership, active teacher, subject, and assignment-history sources already used by the manager page. No finance amounts were fabricated or added to the academic matrix.
- No database SQL was executed, no tests were run, and no production deployment or merge occurred. Runtime verification remains deferred to the agreed isolated test phase.


## Actual-receipt subject and teacher finance model — 2027-01-02

- Added `docs/institute-actual-receipt-subject-teacher-finance-model-2027.md` defining the canonical subject fee item, immutable teacher snapshot, actual receipt, per-subject receipt allocation, unapplied student credit, 60/40 share, Institute-only expenses, and signed teacher payout invariants.
- Read-only inspection of the connected production Supabase schema found the three isolated finance test tables, but no canonical real-finance fee, receipt, allocation, expense, payout, payroll or ledger tables. Existing UI RPC references therefore do not prove that a real-finance schema is deployed.
- The specification explicitly prohibits synthetic amounts, test fixtures, or opening balances in real finance tables and requires actual receipt allocation to a subject fee item before any teacher earning is created.
- Next implementation dependency: reconcile the existing finance RPC/UI contracts and consolidate review SQL into one ordered migration before adding the live subject/teacher actual-receipt read model.
- No production SQL was executed, no financial amounts were inserted, no tests were run, and no merge or deployment occurred.


## Actual subject receipts — review migration foundation — 2027-01-02

- Added `supabase/review/institute_actual_subject_receipts_v1_review.sql` on the feature branch only.
- Defines review-only fee items with a subject and immutable teacher snapshot, actual receipt records, per-fee-item allocations, 60/40 allocation split, monthly fee issuance from active subject assignments, and manager fee-item read RPC.
- Mastercard receipt posting requires an external reference and manager verification. Cash receipts reject card-only metadata. Any amount not allocated remains student credit; only allocated actual receipts generate teacher earnings.
- This is a foundational review draft, not a production-ready consolidated migration. It still needs idempotency-key handling aligned with the existing receipt UI, finance dashboard/report RPCs, append-only reversal model, expenses/payroll integration, signed teacher payout integration, and a complete SQL dependency/ACL/concurrency review.
- No production SQL was executed, no values were inserted, and no test records were created. The feature branch was not merged or deployed.

## Work completed in this pass — 2027-01-02

- Removed the hard-coded 100,000 IQD fallback from the manager's registration-intake deposit display. A missing amount is now shown as "غير محدد"; the UI must not imply that an amount was received when the request contains no recorded amount.
- Removed the obsolete test-teacher badge from the intake subject display. Teacher names are displayed only from the request's actual teacher_name field.
- Reconfirmed the live receipt form still records a student-level amount and uses the legacy `institute_post_student_receipt` RPC; it does not yet allocate the payment per subject/teacher. The per-subject finance review SQL remains unconnected and must not be represented as live.
- Student and guardian portal pages remain non-authenticated shells. No login, student data, or guardian-linked child data is exposed by these pages yet.
- No Supabase writes, migrations, production deployments, or test financial entries were performed in this pass.

## Additional finance review — 2027-01-02

- Corrected a malformed dollar-quote delimiter in the review-only `institute_list_manager_fee_items_v1` function definition. This was a static source correction only; the SQL was not applied to Supabase.
- Read-only inspection of the live database's public finance-related routine signatures returned only `institute_get_finance_test_dashboard_v1()`. No production receipt, fee-item, allocation, expense, payout, or finance-dashboard RPC was found in that routine-name scan.
- The current manager receipt UI still calls the legacy `institute_post_student_receipt` and `institute_list_manager_receipts_v2` contracts. The review SQL defines a separate API and is not yet compatible with that UI.
- Required before the financial workflow can be called ready: add a stable idempotency key to the new receipt API, define a transaction-safe credit ledger and correction/reversal workflow, reconcile legacy UI/RPC contracts, and test duplicate/retried/concurrent submissions and whole-IQD 60/40 rounding.
- No real receipts, fees, expenses, payouts, opening balances, or test values were created. No production SQL was executed.
- Added `docs/institute-actual-finance-acceptance-matrix-2027.md` with isolated acceptance cases for fee issuance, actual receipts, 60/40 rounding, unapplied credit, over-allocation, teacher reassignment history, Mastercard verification, idempotency, concurrency, reversals, role isolation, printing, and payout signatures. These are test requirements, not passed tests.

## Receipt idempotency contract — 2027-01-02

- Extended the review-only actual receipt table with a required UUID idempotency key, unique per student membership, and a stored request fingerprint.
- Extended `institute_post_actual_receipt_v1` to require that key. A retry with the same membership, key, and payload returns the original receipt and its persisted allocation totals rather than inserting a second receipt. Reusing the same key with a different payload is rejected.
- Receipt posting remains serialized by the existing transaction advisory lock and membership row lock, while fee-item row locks protect remaining balances.
- Corrected the malformed dollar-quote delimiters in `institute_list_manager_fee_items_v1`.
- This contract is still review-only. The live manager UI has not been switched to it, and the caller-side key persistence/rotation policy must be reconciled with the new API before integration. No production SQL was applied and no runtime test was performed.

## Teacher payout and signed voucher contract — 2027-01-02

- Added `docs/institute-teacher-payout-signed-voucher-model-2027.md` defining the payout lifecycle: prepared, printed, signed/awaiting manager confirmation, confirmed, and voided.
- The contract separates teacher earned share from actual payout. Only a manager-confirmed handover with actual date and signed paper receipt evidence reduces the teacher's unpaid balance. Prepared/printed vouchers do not count as paid.
- Defined overpayment protection, idempotent confirmation, concurrent payout locking, teacher-only settlement visibility, private signed-voucher evidence, and append-only reversal requirements.
- Reconciled the actual receipt RPC grant signature with its new idempotency-key parameter. Static source review confirms the required key, unique membership/key constraint, payload mismatch rejection, and corrected dollar-quote delimiters.
- Payout schema, RPCs, storage policies, and UI integration remain unimplemented; this is a design contract, not a live workflow. No production SQL, financial data, test records, merge, or deployment occurred.

## Institute expense ledger and 40% share contract — 2027-01-02

- Added `docs/institute-expense-ledger-and-institute-share-2027.md` defining expense categories, posted/draft/reversed lifecycle, evidence, audit history, idempotency, concurrency-safe balance protection, and manager-only access.
- Explicitly isolates teacher 60% earnings from Institute operating expenses. Expenses may reduce only the Institute's 40% share; unallocated student credit and unpaid fees cannot fund expenses.
- Defines separate reporting for actual cash/card receipts, teacher earnings/payouts, Institute share, expenses, and student credit.
- This is a design contract only. No expense schema, RPC, manager UI integration, or financial records were created. Production SQL remains untouched.

## Consolidated finance architecture and UI inventory — 2027-01-02

- Added `docs/institute-finance-consolidated-schema-plan-2027.md` defining the canonical dependency order for fee items, actual receipts, persistent student credit, share accounting, Institute expenses, teacher payouts, read models, and ACL review.
- Identified a material gap in the current receipt SQL: unapplied credit is returned as a calculated remainder but is not persisted, so it cannot safely be applied to a later subject fee. A dedicated append-only credit ledger and atomic credit-application operation are required before production.
- Added `docs/institute-finance-ui-rpc-inventory-2027.md` based on static inspection of `institute.js`. It records the current legacy RPC names and arguments, distinguishes employee payroll from teacher 60% payouts, and documents that the current teacher payout UI posts before printing a signature area. This does not satisfy signed-voucher-before-confirmation requirements.
- Confirmed the current expense form posts immediately and supplies no attachment path. A draft/post/reversal lifecycle and evidence handling remain required.
- No UI files were changed in this pass. No production SQL, financial records, tests, merge, or deployment occurred.

## Persistent student credit review implementation — 2027-01-02

- Added review-only student credit application and ledger tables. Actual receipt posting now records unallocated amounts as student credit liabilities in the same transaction.
- Added a manager-only credit application RPC with idempotency and payload mismatch protection. It consumes credit from original receipt sources in received-date order and creates subject allocations against those source receipt IDs.
- Removed the one-allocation-per-receipt/fee-item uniqueness restriction in the review draft so a later credit application can add another allocation against the same original receipt and fee item without overwriting history.
- Added five isolated acceptance cases (F19–F23) for persisted credit, source-receipt FIFO use, retry safety and insufficient-balance rejection.
- Static SQL still requires formal PostgreSQL compilation and detailed review of transaction locking, reversals, accounting semantics, ACLs and integration. No production SQL was executed and no financial/test data was created.


## Append-only finance corrections and reversals — 2027-01-02

- [x] Added a review design for receipt refunds, allocation reversals, source-linked student credit corrections, Institute expense reversals, and teacher payout recovery.
- [x] Defined cumulative source-amount limits, idempotency/fingerprint behavior, manager-only authority, source links, deterministic locking, and preservation of original rows.
- [x] Added isolated acceptance cases F24–F38.
- [ ] Implement and compile typed reversal tables/RPCs only after reconciling current expense, payout, cash/card ledger and evidence-storage schemas.
- [ ] Resolve teacher payout recovery versus receivable/offset policy before implementing payout reversals.
- No production SQL, real financial entries, tests, merge or deployment were performed.


## Institute share ledger and expenseable balance — 2027-01-02

- [x] Added a canonical review contract for the Institute 40% share ledger, source-linked events, signed balance formula and cash/card separation.
- [x] Defined one shared transaction-lock requirement across actual allocations, credit applications, allocation reversals, expense posting and expense reversals.
- [x] Added isolated acceptance requirements S01–S15.
- [ ] Reconcile exact current receipt/allocation, expense, cash/card and payroll schemas and every legacy writer before creating executable SQL.
- [ ] Resolve whether employee payroll is funded from Institute share and define its one-time ledger debit path.
- [ ] Confirm Mastercard refund/settlement semantics and verify effective RLS/ACL/storage policies.
- No production SQL, financial entries, tests, merge or deployment were performed.


## Employee payroll funding and no-double-counting rule — 2027-01-02

- [x] Added a payroll funding contract: employee/admin salaries are Institute operating expenses funded from the Institute 40% share; teacher 60% remains separate.
- [x] Defined payroll period creation, expense recognition on manager approval, and payment as settlement of the payable without a second Institute-share debit.
- [x] Added isolated acceptance requirements W01–W14.
- [ ] Inspect exact payroll RPC SQL, grants, tables and ledger effects; replace/refactor direct payment flow if it cannot represent approval and settlement separately.
- [ ] Verify payroll approval and other expense writers share the canonical Institute-share lock.
- No production SQL, real payroll entries, tests, merge or deployment were performed.


## Finance role security and RPC hardening review — 2027-01-03

- Added `docs/institute-finance-role-security-and-rpc-hardening-review-2027.md` with a manager/teacher/student/verified-guardian/anonymous access matrix and SEC01–SEC18 isolated security cases.
- Static review of `supabase/review/institute_actual_subject_receipts_v1_review.sql` confirms manager-only RLS policies for its five finance tables and explicit manager checks in the listed SECURITY DEFINER functions. This is review-file evidence only, not proof of live Supabase deployment or complete security.
- Identified blockers: role-specific finance read projections are not included in that SQL; caller-supplied Mastercard verification is not settlement proof; treasury/reconciliation is absent; receipt and credit application use different advisory lock keys; generic credit reversal is underconstrained; receipt/fee ownership and duplicate allocation-line protections need stronger database-level enforcement; final SQL text contains literal backslash-n sequences requiring raw-file/parser validation.
- Legacy UI RPC names are not proof of live function existence or safe implementation. Exact catalog definitions, overloads, grants, owners, search_path, RLS, storage and browser direct access still require read-only preflight.
- No production SQL was executed, no real finance data was created, and no merge/deployment occurred.


## Student registration, approval and teacher assignment security review — 2027-01-03

- Added `docs/institute-registration-approval-and-teacher-assignment-security-review-2027.md` defining the agreed application → manager decision → payment verification → account provisioning → 2027 membership → manager-confirmed assignment → teacher roster lifecycle.
- Static source review found the public registration form's submit handler always stops when at least one subject is selected; since one subject is required, valid submissions are currently blocked. This is a deliberate stop until real teacher choices are available, but the public intake is not operational.
- The form currently requires at least three name tokens, while the accepted rule is two or more names including compound names. This mismatch must be corrected.
- The form says 2026–2027, while the new intake is for the 2027 cohort. Cohort labels and server validation need alignment.
- The manager queue's visible accepted-intake path is preliminary acceptance followed by linking an existing student account; a secure new-account provisioning path for new 2027 applicants is not evidenced in the reviewed UI.
- The deposit confirmation prompt hardcodes 100,000 IQD although the amount is manager-configurable. It must confirm the exact amount snapshotted on the individual request.
- A hard-coded Mastercard destination is present in the public form; its ownership/approval was not verified. Do not treat reference submission as payment proof.
- The public Edge Function source and exact registration RPC definitions were not verified in the reviewed branch. The UI names alone do not prove deployed/secure implementations.
- The assignment UI uses direct client reads of membership, teacher and subject tables; final RLS and manager-only bounded read paths must be checked. Teacher roster visibility must derive from active manager-confirmed assignment rows only.
- Added REG01–REG26 isolated acceptance requirements. No registration/account/assignment code was changed in this pass because the Edge Function and canonical SQL contracts were not established; no production SQL, account or student data was touched.


## Registration backend tree inventory and assignment SQL review — 2027-01-03

- [x] Read the complete recursive feature-branch Git tree (not truncated) and verify the exact backend source inventory.
- [x] Confirmed that `institute-student-registration` is called by the public form but its Edge Function source is absent from the branch; only `student-auth` and `send-push-notification` Edge Function directories are present.
- [x] Confirmed no registration intake schema/RPC migration is tracked in the branch tree; the registration RPC names used by the UI have no authoritative SQL definitions in the reviewed branch.
- [x] Reviewed the actual fixed-section assignment migration: manager check, approved membership/application, selected-subject validation, teacher/subject and same-year approved teacher membership validation, historical assignment closure/insertion, and current-assignment teacher roster filtering.
- [x] Documented why Academy `student-auth` public registration cannot be reused for Institute intake: it creates and auto-approves accounts, expects four name tokens, and uses Academy grade labels.
- [ ] Implement and review the dedicated Institute intake Edge Function and canonical request schema/RPCs before enabling the public form.
- [ ] Verify live Supabase catalog definitions, function ownership/grants, RLS and base table constraints before relying on branch SQL.
- [ ] Add robust validation for malformed assignment UUIDs and verify no overlapping active assignments; confirm dashboard teacher membership/year checks.
- [ ] Implement manager-only, idempotent new-2027-account provisioning and exact per-request deposit confirmation before creating active membership.
- No production SQL, accounts, student data, merge or deployment occurred.


## Manager workflow, teacher service and portal security review — 2027-01-03

- [x] Confirmed the manager UI calls `/functions/v1/institute-teacher-requests` for list/approve/reject, but no matching Edge Function source exists in the complete feature-branch tree.
- [x] Documented the security requirements for teacher account provisioning, one-subject-only enforcement, idempotency, temporary-password one-time disclosure, forced password change, manager authorization and audit history.
- [x] Identified manager UI issues: permanent deletion offered for every intake status; deposit confirmation hardcoded to 100,000 IQD instead of the request's stored amount; existing-account link text hardcodes 2026-2027; direct table reads require verified manager-only RLS or bounded RPCs.
- [x] Confirmed student and parent portal pages remain static placeholders with no personal data access. Parent verified-link schema and child-scoped read RPC are not evidenced in reviewed branch files.
- [x] Confirmed teacher portal calls the dashboard RPC present in the tracked migration, but live deployment and effective permissions remain unverified.
- [ ] Implement and verify the dedicated teacher-requests Edge Function against canonical application/account schemas.
- [ ] Replace permanent deletion with audited cancellation/withdrawal and correct request-specific deposit/year display.
- [ ] Verify manager-only RLS/ACL for every direct table read and use parent-scoped read models after verified guardian linking.
- No production SQL, account, student data, merge or deployment occurred.


## Live Supabase access-control preflight — 2027-01-03

- [x] Read-only inspection confirmed the connected production project is healthy and identified the live Institute tables, RLS state, policies, Edge Functions and SECURITY DEFINER catalog.
- [x] Confirmed the live Edge Function inventory contains only `student-auth` and `send-push-notification`; the Institute registration and teacher-request endpoints called by the UI are not deployed under those names.
- [x] Recorded the exact live Institute RLS policy inventory. Several tables have RLS enabled but no policies; class assignments and student-subject assignments currently have manager-only policies and no direct teacher/student SELECT policy.
- [x] Captured security advisor findings: 5 anon-executable and 38 authenticated-executable SECURITY DEFINER functions, plus leaked-password protection disabled and 9 RLS-enabled/no-policy tables.
- [x] Identified live legacy defects requiring reconciliation: hard-coded 2026-2027 teacher membership year, class capacity default of 25, class deletion that deletes assignment history, and hard-delete registration request RPC.
- [ ] Review all exposed SECURITY DEFINER function overloads and their actual callers before tightening grants; preserve Academy behavior and avoid blanket ACL changes.
- [ ] Replace obsolete class/capacity and hard-delete paths with the agreed six fixed sections and audited archival/history preservation.
- [ ] Implement and test the missing Institute Edge Functions and verified guardian link/read model before enabling student/teacher/parent portals.
- [ ] Run isolated role simulations (anon, unrelated authenticated, student, teacher, guardian, manager) after migration consolidation; no role simulation was performed in this read-only preflight.
- Added `docs/institute-live-supabase-access-control-preflight-2027-01-03.md` with detailed live findings.
- No production SQL, migration, account, student data, test record, merge or deployment was performed.


## SECURITY DEFINER function exposure review — 2027-01-03

- [x] Inspected live public-schema SECURITY DEFINER function signatures, owners, search_path settings, ACLs and effective EXECUTE privileges.
- [x] The exact catalog inventory contains 38 distinct signatures with authenticated EXECUTE; 5 of those are also executable by anon. The earlier shorthand of 38 authenticated plus 5 anonymous must not be interpreted as 43 distinct signatures.
- [x] Reviewed the five anonymous endpoints. The stage leaderboard exposes full student names publicly; public quick-question state/submission and masked general leaderboard need token/rate-limit and answer-disclosure review; the deposit getter returns only the configured deposit integer.
- [x] Confirmed many Academy student functions bind records to auth.uid() and admin actions contain explicit admin guards; keep these contracts intact while mapping all client callers before any grant change.
- [x] Identified live Institute legacy blockers: hard-delete class and registration-request functions; capacity-based class creation with default 25; legacy assignment functions tied to capacity-based classes; registration-request list returns sensitive address/contact fields and must remain manager-only.
- [x] Recorded the 38 exact signatures and risk priorities in `docs/institute-security-definer-function-exposure-review-2027-01-03.md`.
- [ ] Decide and implement masked stage leaderboard output; add/verify public quick-question abuse controls and safe answer reveal.
- [ ] Replace legacy class and request hard-delete operations with audited archival/cancellation preserving history.
- [ ] Map all frontend RPC call sites and verify overload-specific least-privilege grants before changing ACLs; avoid blanket revokes that could break Academy workflows.
- [ ] Validate teacher dashboard membership/year/assignment scoping and finance-test function isolation against canonical 2027 schema.
- [ ] Run authenticated role simulations after the migration design is consolidated.
- No ACL, database, account, student, finance, migration, merge or deployment changes were made.


## Storage, evidence and portal session review — 2027-01-03

- [x] Traced the current manager receipt flow: it posts a legacy receipt RPC and prints a browser receipt; no Storage upload or persisted receipt scan is wired.
- [x] Traced teacher payout UI: it posts the payout before printing a blank signature area; no signed-voucher upload, actual signed date, or manager-confirmed evidence step is wired. This does not satisfy the agreed signed paper receipt requirement.
- [x] Confirmed expense UI supplies a null attachment path and no evidence upload flow.
- [x] Cross-checked the live private Storage buckets and policies; no dedicated Institute evidence bucket/path or Institute-specific receipt/voucher policy was observed.
- [x] Confirmed teacher portal uses direct Supabase password sign-in and does not register/check the live Academy student active-session table.
- [x] Reviewed the tracked teacher dashboard migration: it checks active teacher account/teacher rows and active current assignments, but does not itself verify approved teacher membership for the target academic year; it also returns student phone numbers.
- [ ] Implement a private Institute evidence-storage model with role- and record-scoped policies for student payment proof, teacher signed payout vouchers, and expense evidence.
- [ ] Replace payout post-then-print with draft -> print -> signed evidence capture -> manager confirmation -> atomic payout; preserve audit and idempotency.
- [ ] Decide and minimize teacher-visible student contact fields.
- [ ] Add Institute-specific single-active-session enforcement for student and teacher paths and validate sessions in sensitive RPCs.
- [ ] Add target-year teacher membership validation to the dashboard server-side read path.
- Added `docs/institute-file-flow-and-portal-session-review-2027-01-03.md` with source and live-policy details.
- No production SQL, Storage, files, accounts, financial rows, merge, deployment, or role simulation was performed.

## Migration consolidation readiness gate — 2027-01-03

- [x] Re-read the complete tracked Supabase tree and confirmed the Institute backend is still split between a two-function fixed-section migration and a separate review-only finance SQL file; no consolidated Institute foundation migration exists.
- [x] Confirmed the current manager UI calls legacy receipt/payout/expense/payroll RPC names that are not defined by the reviewed finance SQL; the new actual-receipt API is a different contract and is not integrated with the current UI.
- [x] Found and corrected the two literal backslash-n separators in the finance review SQL grant/revoke statements; re-fetched the file and verified no literal backslash-n remains. PostgreSQL parser/compile testing is still pending in an isolated database.
- [x] Recorded the underconstrained credit_reversal ledger entry and the absence of PostgreSQL compile, disposable migration, role simulation, and end-to-end integration evidence.
- [ ] Consolidate canonical Institute foundation, registration, assignment, academic, finance, evidence-storage, and session schemas into one ordered migration sequence.
- [ ] Reconcile UI RPC contracts with the consolidated schema and compile/test the full sequence in a disposable environment before production review.
- Added docs/institute-migration-consolidation-readiness-gate-2027-01-03.md.
- No live SQL, source behavior, accounts, records, merge, or deployment were changed.
- Added `docs/institute-canonical-migration-dependency-plan-2027-01-03.md` with the ordered foundation, intake, access/session, academic, finance, signed-voucher, UI integration, and isolated acceptance gates.
- Corrected finance SQL formatting only on the development branch; no database execution or production change was performed.


## UI RPC to tracked SQL contract inventory — 2027-01-03

- [x] Scanned all 10 tracked SQL files under `supabase/` on the development branch and extracted 11 function declarations.
- [x] Extracted 35 unique RPC names called by `institute.js`.
- [x] Recorded 34 UI RPC names with no matching function declaration in the tracked Supabase SQL tree; this is a branch-source mismatch finding, not proof of live absence.
- [ ] Inspect exact live definitions and ACLs for each unmatched RPC before deciding to preserve, replace, or deprecate it.
- [ ] Create typed caller/argument/result/role/transaction contracts and implement backend plus UI changes together.
- Added `docs/institute-ui-rpc-sql-contract-gap-inventory-2027-01-03.md`.
- No SQL was executed; no live function, policy, data, account, merge, or deployment was changed.


## Registration UI alignment — 2027-01-03

- [x] Updated the public application page label from 2026–2027 to the 2027 cohort.
- [x] Updated the public form name rule to accept two or more whitespace-separated name parts, including compound names.
- [x] Updated the manager's existing-account linking confirmation to identify the 2027 cohort.
- [x] Re-fetched both files and verified the visible label and client-side token-count validation match the agreed rule.
- [ ] Keep registration submission stopped until the dedicated Institute intake Edge Function and authoritative teacher directory are implemented and tested. The UI wording change does not activate registration.
- [ ] Validate the 2027 academic_year database value and approved teacher membership contract before changing the teacher dashboard authorization query.
- No production database, account, student record, deployment, or merge was changed.


## Teacher request Edge Function contract review — 2027-01-03

- [x] Extracted the exact browser request and response contract for `institute-teacher-requests` from `institute.js`.
- [x] Verified the tracked Edge Function tree contains only `student-auth` and `send-push-notification`; the requested teacher endpoint has no tracked implementation.
- [x] Recorded action payloads, response shapes, authorization, atomicity, one-subject, credential and audit requirements in `docs/institute-teacher-request-edge-function-contract-review-2027-01-03.md`.
- [ ] Do not enable teacher application approval/account provisioning until exact schema and Auth lifecycle contracts are verified and isolated tests pass.
- No production database or Auth changes, migrations, deployments, or account creation were performed.


## Branch isolation follow-up — 2027-01-03

- [x] Re-copied the teacher request Edge Function contract review into `institute-structure-2027` and re-fetched it to verify exact content.
- [x] Confirmed the only commit unique to `main` in the observed one-commit divergence is the documentation addition for this review; no application code or database migration was present in that commit.
- [ ] Keep branches separate. Do not merge, reset, force-push, or rewrite `main` without explicit approval.
- The development branch now contains its own copy of the review. It remains one commit behind `main` because the corresponding documentation commit on `main` was not merged.


## Public Institute registration backend contract review — 2027-01-03

- [x] Extracted the complete current public form payload and browser-side validation.
- [x] Confirmed no tracked `institute-student-registration` Edge Function exists; the form remains blocked before network submission.
- [x] Confirmed the existing `student-auth` function is Academy account registration with different approval/name/stage semantics and must not be reused for Institute intake.
- [x] Recorded the unverified hardcoded Mastercard destination and the fallback deposit display as unresolved safety blockers.
- [ ] Keep Institute registration stopped until pending-only intake, teacher directory, manager approval and payment verification are implemented and isolated tests pass.
- No production database, Auth, migration, payment destination or deployment changes were made.


## Live Edge Function reconciliation — 2027-01-03

- [x] Corrected the earlier source-only inventory: live Supabase has ACTIVE `institute-student-registration` v5 and `institute-teacher-requests` v4, although their source is not tracked on the Git development branch.
- [x] Identified the student endpoint's hardcoded test-teacher directory, `test_teacher=true` requirement, four-name minimum, fixed 100,000 IQD check, and mismatch with current branch form.
- [x] Confirmed live registration table still defaults academic_year to `2026-2027` and enforces four name parts.
- [x] Documented teacher endpoint's manager-auth/provisioning flow and remaining targeted checks.
- [ ] Keep public student submission blocked until live endpoint and table contract are corrected via reviewed migration/deployment and isolated tests.
- No live SQL, Auth, function deployment, form submission or production data change was made.

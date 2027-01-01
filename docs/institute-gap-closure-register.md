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
- [x] Manager-selected reversal policy is resolved: no automatic recovery or deduction from future teacher earnings; preserve signed historic payouts and record any already-paid teacher portion as a separate pending settlement for manager review.
- [ ] Implement manager-only, reason-required, append-only reversal/settlement RPCs and matching ledger representation; block a receipt reversal if the already-paid teacher portion cannot be represented safely. Test partial/full reversals, duplicate retries, concurrency, rollback and reconciliation in the deferred comprehensive test phase.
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


## Teacher attendance roster identity fix — 2027-01-01

- Static source review found that the teacher attendance UI matched roster students to a timetable session using only `class_name` and `subject_name`. Identically named sections in different class records could therefore be mixed in the browser view.
- The roster projection review now carries the canonical `class_id` alongside the display name, and the teacher portal requests that field and matches attendance students by `class_id` plus subject.
- This is a branch-only source correction. The projection SQL remains review-only; no SQL was executed and no tests were run. The timetable read model must continue returning the canonical `class_id`; confirm this in the consolidated migration and comprehensive test phase.


## Timetable class identity contract — 2027-01-01

- Follow-up inspection confirmed the timetable read RPC did not return `class_id`, although the teacher attendance UI now needs it to match the correct roster. Added `class_id` to the review RPC output and selected it from the canonical session record.
- This additive field supports stable matching when different classes share the same display name. The SQL remains review-only; no production SQL or tests were run. Confirm all callers tolerate the additive output and include the matching RPC signature in the consolidated migration.


## Assessment teacher identity hardening — 2027-01-01

- Static review found the shared assessment teacher authorization helper checked an active teacher-account mapping and active teacher record, but did not also require an approved canonical teacher membership for the same Auth user and teacher ID.
- Tightened the review SQL helper so teacher access requires all three: active account mapping, active teacher record, and approved teacher membership. Manager authorization remains separate.
- The change affects gradebook read, grading, exam attendance, and teacher-owned assessment operations that use the shared helper. Review-only SQL; no database execution and no tests were run. The isolated test specification must include suspended/pending teacher membership cases.


## Approved teacher membership enforcement across read models — 2027-01-01

- [x] Teacher assessment selector now requires an approved canonical teacher membership matching both the authenticated user and teacher ID, in addition to the active account mapping and teacher record.
- [x] Teacher timetable and lesson-attendance read paths now apply the same approved-membership requirement to teacher-scoped rows.
- [x] Teacher note reader now requires approved membership both for its active-teacher gate and for assignment-specific note visibility.
- [x] Teacher finance summary and payout history self-read RPCs now deny access unless the authenticated user has the matching approved teacher membership.
- [ ] Include pending, suspended, archived, mismatched teacher-ID and inactive mapping cases in the deferred comprehensive security test phase; confirm all updated function definitions and grants in the consolidated migration.
- Review-only SQL changes on the feature branch. No database execution, tests, merge, or deployment were performed.


## Approved teacher membership enforcement — write paths — 2027-01-01

- [x] Teacher lesson-attendance marking now requires the active account mapping, active teacher record, and matching approved teacher membership.
- [x] Reasoned lesson-attendance correction now applies the same approved-membership requirement before changing a record or writing its audit event.
- [x] Teacher-note create/update now requires the matching approved teacher membership in addition to the current active student-subject assignment and active teacher mapping.
- [x] Static inspection confirmed the teacher roster RLS policy already requires an approved teacher membership and active current student-subject assignment.
- [ ] Include all pending/suspended/archived, mismatched identity, inactive mapping, and transfer cases in the deferred comprehensive test phase; consolidate all related function versions and ACLs before release.
- Review-only SQL on the feature branch. No database execution, tests, merge, or deployment were performed.


## Attendance authorization consistency correction — 2027-01-01

- [x] Normalized the teacher-membership predicate in the attendance-marking RPC to one matching approved-membership check (removed a redundant duplicate introduced during sequential hardening).
- [x] Added the missing matching approved-teacher-membership check to the attendance-correction RPC as well.
- [x] Static source inspection confirms both attendance write RPCs now include the approved-membership predicate.
- [ ] Recheck the complete consolidated migration and execute authorization, correction, and audit tests only in the deferred comprehensive test phase.
- Review-only SQL on the feature branch; no production execution, tests, merge, or deployment.


## Single source of truth for final closure

The ordered release dependencies, review-artifact index, superseded-draft exclusions, acceptance matrix and release gates are consolidated in `docs/INSTITUTE-RELEASE-CLOSURE-MASTER-PLAN.md`. Use that master plan as the navigation index; this register remains the detailed record of individual source-level changes. Its checkboxes do not mean production activation.

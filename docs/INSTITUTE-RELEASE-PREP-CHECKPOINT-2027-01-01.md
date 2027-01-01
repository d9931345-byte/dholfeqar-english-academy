# Institute release preparation checkpoint — 2027-01-01

## Scope and safety
This branch is an isolated release-preparation branch created from `feature/future-generation-institute-private`.
No production Supabase schema, data, policies, RPCs, or application deployment were changed.
Production project reviewed: `zgaedqrrbneesvlsuylp`.

## Confirmed production blockers
- The production database does not currently contain the canonical `public.institute_memberships` table required by the planned student/teacher/guardian access model.
- No `public.institute_%` RPC functions were found in the production catalog during the read-only inspection.
- Existing institute pages are not a complete operational workflow; student/guardian interfaces and teacher operations still have placeholder or disconnected areas.
- Finance implementation remains review-stage code and must not be used for real collections or teacher payouts.
- The development branch and `main` are diverged (development branch was reported 495 commits ahead and 6 behind). Do not merge blindly.

## Source assembly defect
In `docs/sql/institute-group-assessments-v2-review.sql`, the transaction is rolled back before the final ACL statements:
```sql
ROLLBACK;
REVOKE ALL ON FUNCTION public.institute_list_manager_assessments_v2() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.institute_list_manager_assessments_v2() TO authenticated;
```
The ACL statements therefore target a function whose creation has already been rolled back in that review script. In a consolidated migration, create/replace the function and apply its intended grants/revokes within the same outer transaction, before COMMIT. Confirm the final signature and role access before applying.

## Required release work before production
1. Reconcile the authoritative schema and dependency order for memberships, student/teacher identity, academic groups, timetable, attendance, assessments, guardian links, notes, finance, and payout acknowledgement.
2. Rebuild a single deployable migration from reviewed source fragments. Do not concatenate review scripts; remove nested transaction wrappers and resolve all function dependencies and ACLs.
3. Validate the four-name student-name rule. The current requirement is exactly four names; inspect the PostgreSQL regex/escaping in the source migration and prove it with positive and negative test cases.
4. Add complete RLS and RPC authorization tests for manager, teacher, student, guardian, anonymous, and cross-user access. Teachers must not see guardian home addresses or unrelated private data; guardians must only see manager-verified linked children.
5. Resolve finance blockers before enabling real transactions:
   - idempotent concurrent receipt creation;
   - auditable FIFO credit allocation and reconciliation;
   - atomic audited receipt reversal, preserving signed historic teacher payouts and routing already-paid teacher share to manager-reviewed pending settlement (no automatic teacher deduction);
   - salary/expense category consistency;
   - reporting-view security and period semantics;
   - active teacher identity/membership checks for payout;
   - opening balances and academic-year/time-zone boundaries.
6. Test physical receipt and signed teacher-payout voucher printing on the actual printer.
7. Complete browser end-to-end tests against an isolated non-production Supabase project and reconcile test ledgers before any production release.

## Non-negotiable release gate
Do not run DDL or mutating SQL against production, do not deploy the branch, and do not merge to `main` until the migration has been reviewed, executed successfully in an isolated project, passed authorization and workflow tests, and the owner has explicitly approved production release.

## Current status
This file records the release-preparation findings only. It is not a migration, does not claim the system is ready, and does not authorize production changes.


## Follow-up source verification
- The four-name constraint expression in `institute-phase1-foundation-review.sql` is `regexp_split_to_array(btrim(student_name), E'\\\\s+')`. In PostgreSQL, the E-string reduces the doubled backslash to the regex whitespace token `\\s+`; the expression is syntactically consistent with splitting on whitespace. This is a static reading only: positive/negative cases and existing-data validation still must run in an isolated database before release.
- The assessment review file confirms the ACL ordering defect at its end: line 783 executes `ROLLBACK`, then lines 785–786 revoke/grant `institute_list_manager_assessments_v2()`. Those ACL statements must be moved into the migration transaction after the matching function definition. Do not execute this review file as a migration.
- The assessment file also explicitly models daily/monthly exams as paper-in-person by default and separates exam attendance from lesson attendance and score entry. Preserve this distinction in the production implementation.

## Branch activity
A dedicated branch `institute-release-prep-2027-01-01` was created from `feature/future-generation-institute-private`. This checkpoint was committed there. The source review branch and production remain unchanged.


## Second-pass dependency and transaction audit
Reviewed six additional source artifacts: academic organization, teacher identity, guardian-link RPCs, timetable v2, attendance v2, and teacher-note save/audit.

### New concrete blockers
- `institute-teacher-identity-roster-review.sql` is labelled review-only but ends in `COMMIT`, unlike most review scripts that end in `ROLLBACK`. It must never be treated as a harmless inspection script or executed against production. Extract its definitions into the consolidated migration only after dependency and behavior review; do not copy its transaction boundary.
- `institute-guardian-link-rpcs-review.sql` defines request/review/revoke RPCs that reference `public.institute_guardian_student_links`, but this file does not create that table. The authoritative table definition and its constraints, indexes, RLS, and audit semantics remain to be located/reconciled before the guardian RPCs can be assembled. Do not create a guessed table shape.
- `institute-academic-organization-review.sql` uses `CREATE TABLE IF NOT EXISTS` for its academic tables. This is not a schema reconciliation mechanism: an existing table with a different shape would be silently left unchanged and later statements may fail or, worse, run against an unintended structure. The final migration needs explicit preflight assertions for existing objects and columns.
- The academic organization source grants direct table privileges for selected academic tables while also defining manager-only policies and security-definer RPCs. Reconcile the exact browser call sites and least-privilege requirement; prefer RPC-only access where the UI does not need direct table operations.
- The teacher identity source commits its own transaction. The final migration must have exactly one outer transaction and all DDL, policies, function definitions, and ACLs must be assembled in dependency order.

### Dependency snapshot
- Academic organization depends on the canonical membership foundation and teacher identity.
- Guardian RPCs depend on both canonical guardian/student memberships and the missing guardian-link table.
- Timetable, attendance, and teacher notes depend on academic classes/assignments and the canonical membership model.
- These six files are not independently deployable as a batch; they are source fragments only.

### Release-preparation status
The dedicated branch now contains findings from two static source passes. No source SQL was changed, no migration candidate is declared ready, and no production database was modified.


## Third-pass guardian and teacher schema reconciliation
A recursive repository tree check located additional older review sources and clarified the guardian-table origin:

- `institute_guardian_student_links` is created in `institute-academic-operations-guardian-review.sql`, not in `institute-guardian-link-rpcs-review.sql`. That table definition must be compared field-by-field with the later guardian RPCs before reuse; the older file also creates legacy timetable, attendance, and teacher-note tables, so it must not be imported wholesale.
- `institute-guardian-links-review.sql` creates a different table named `institute_guardian_links` and commits its own transaction. This is a competing/older guardian model, not interchangeable with `institute_guardian_student_links`. Exclude it from the final migration unless a deliberate compatibility migration is designed.
- `institute-independent-teacher-registration-review.sql` creates `institute_teacher_accounts`, `institute_teacher_logins`, and `institute_teacher_applications`, which already exist in the inspected production schema. Do not apply its table-creation statements to production or merge them blindly. Reconcile its provisioning/trigger logic separately with the existing Edge Function and teacher-account schema.
- Both `institute-guardian-links-review.sql` and `institute-independent-teacher-registration-review.sql` end with `COMMIT` despite being review artifacts. Treat them as potentially persistent DDL scripts, not rollback-safe inspection files.

### Revised guardian assembly decision
Use only one canonical guardian/student relationship table. The likely candidate is `institute_guardian_student_links` because the later guardian RPCs and academic operations refer to it, but its old definition must be reconciled with the canonical membership model, verified-link status, revocation/audit requirements, and the actual guardian UI contract. This is not yet approved as the final table shape.


## Fourth-pass UI-to-RPC integration audit
Inspected the RPC call sites in `institute.js`, `institute-teacher.html`, `institute-student.html`, and `institute-parent.html`, then compared their function names with the available SQL review fragments.

### Coverage result
- Manager RPC call names have corresponding definitions in the review source set: applications, approval/rejection, teacher account management, classes, guardian links, finance, receipts, payroll, assessments, and result audit.
- Teacher RPC call names have corresponding source definitions for finance self-read, payout history, timetable, attendance, notes, assessments, and paper-exam gradebook.
- Student and guardian RPC call names have corresponding source definitions for academic profile, timetable, attendance, notes, verified children, guardian results, and guardian finance.
- This is name-level static coverage only. It does not prove exact argument/return-shape compatibility, correct grants, successful execution, or browser end-to-end operation. The manager page also directly queries selected tables/views, so those direct reads require separate RLS/grant verification.

### New concrete duplicate-definition defect
`institute_list_manager_finance_options_v2()` is defined in both:
- `institute-manager-finance-options-employees-v2-review.sql`
- `institute-manager-finance-read-v2-review.sql`

The definitions are not equivalent. The first includes active employees in the returned options; the second returns only students and teachers. If both are assembled, the later `CREATE OR REPLACE` silently replaces the earlier behavior. The final migration must keep one authoritative definition that includes the intended employee options (or explicitly defer employees and remove employee UI paths). Do not include both definitions.

### Transaction assembly warning
A number of manager/identity/finance review files end with `COMMIT`, while timetable/attendance/notes/guardian/assessment fragments end with `ROLLBACK`, and some finance RPC fragments have no wrapper. All transaction boundaries must be removed during extraction and replaced with one reviewed outer transaction in the candidate migration.

### UI integration release gate
Before calling any dashboard integrated, compare each browser RPC call's exact argument names/types and expected result columns with the final SQL signature/return table, verify every direct `.from(...)` read against RLS and grants, and run role-based browser tests. Name matching alone is insufficient.


## Fifth-pass Supabase test-project check
Supabase project inventory shows a separate project named `dholfeqar-registration-test` (`ugvqkeaupjggpllfzupp`) in addition to production `DHOLFEQAR-ACADEMY` (`zgaedqrrbneesvlsuylp`).
Read-only inspection found:
- no `public.institute_%` tables in the registration-test project;
- existing registration-test tables `registration_test_attempts` and `registration_test_profiles`;
- one estimated live row in `registration_test_attempts`.

Therefore, the registration-test project is not an empty institute sandbox. It must not be reset or repurposed by dropping/overwriting its existing test tables. No DDL or data mutation was run in either Supabase project. A dedicated clean sandbox or an explicitly approved isolated schema/project is still required for full migration execution and RLS testing.


## Sixth-pass teacher payout voucher review
Inspected the full two-stage payout voucher source, including prepare, cancel, signed confirmation, manager listing, and ACLs.

### Confirmed design alignment
- The intended flow is draft voucher → physical teacher signature → manager confirmation → payout posting.
- Confirmation refuses unless the manager explicitly confirms that the teacher signed and supplies an actual receipt date.
- Payout posting, FIFO allocation to teacher earnings, cash-ledger outflow, voucher state transition, and audit event are performed in one database transaction.
- The prepare and confirm functions use the shared advisory lock key `geel_future_institute_share_spend` for account-balance contention. All expense/payroll/legacy/reversal writers must use the same lock for this protection to remain valid.
- Unsigned vouchers can be cancelled with a required reason; signed/posted vouchers are not cancellable through this path.

### Remaining checks before production
- The source file uses `CREATE TABLE IF NOT EXISTS` plus a limited `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`; this does not prove compatibility with any pre-existing voucher table or payout table. Add explicit column/type/constraint preflight checks before production migration.
- Verify the canonical teacher identity/account/membership relationships and the intended manager authority for preparing and confirming payouts.
- Validate exact existing payout table columns, constraints, and foreign-key compatibility for `voucher_id`.
- Test retries, concurrent voucher confirmations, stale earnings, cancellation/confirmation races, ledger balance contention with expenses and payroll, and exact payout allocation reconciliation.
- The source artifact ends with COMMIT despite its review-only label. Do not execute it directly; extract definitions into the consolidated migration and remove its transaction boundary.
- The payout history and teacher self-read paths still need exact return-shape, identity-scoping, and effective ACL verification.

### Status
This was a source-level review only. No production SQL, schema, records, or deployed code changed in this pass.


## Seventh-pass production Supabase advisor snapshot
Read-only Supabase advisor checks were run on the production academy project on 2027-01-01.

### Security advisor findings
- Four tables were reported with RLS enabled and no policies: `academy_content_push_events`, `institute_teacher_applications`, `institute_teacher_logins`, and `student_auth_rate_limits`. The institute teacher application/login tables were already intentionally kept without direct client policies in the prior access review; confirm their access is exclusively through trusted server-side flows before changing anything.
- Four anonymous-callable SECURITY DEFINER RPCs were reported for direct-question/leaderboard functionality: `get_quick_question_leaderboard()`, `get_quick_question_leaderboard_by_stage(text)`, `get_quick_question_state(uuid,text)`, and `submit_quick_question_answer(uuid,integer[],text)`. These may be intentional public participation endpoints; inspect function bodies and abuse/rate-limit protections before changing grants.
- Seventeen authenticated-callable SECURITY DEFINER functions were reported across academy admin, payment, exam, and quick-question features. Advisor warnings alone do not establish a vulnerability; each function must be checked for internal authorization and intended caller roles.
- Leaked-password protection is disabled in Supabase Auth. This is an academy-wide Auth setting, not an institute schema dependency; do not change it as part of this institute release without a separate decision.
- Health advisor returned no findings.

### Scope decision
Do not mass-revoke function execution or add blanket RLS policies based only on advisor warnings. That could break academy student workflows. Keep this as a separate security-review item after institute release work, and inspect institute-specific access paths individually.
- Advisor snapshot is read-only; no settings, grants, policies, or data were changed.


## Eighth-pass production schema vs manager direct-table access
Compared the manager browser page's direct Supabase table operations with the live production catalog and RLS policies.

### Live production state confirmed (read-only)
- Production still has only the initial institute objects: `institute_admins`, `institute_applications`, `institute_teachers`, `institute_teacher_accounts`, `institute_teacher_applications`, and `institute_teacher_logins`.
- Production has no `institute_%` RPC functions at all.
- Current policies cover only manager identity, own/manager application access, teacher-account owner/manager reads, and active teacher directory reads plus manager writes.
- The manager browser page contains direct reads/writes for future objects including `institute_memberships`, `institute_classes`, `institute_subjects`, `institute_class_assignments`, `institute_student_subjects`, and finance/payroll objects such as `institute_payroll_periods` and `institute_receipts`. These objects are not present in production at this time.
- This confirms the page is not currently a complete operational manager console against production. Several code paths are intentionally guarded and display unavailable-state messages when the underlying schema is absent.

### Access-model issue to resolve in the final build
- The manager page uses direct table operations for class/subject/student allocation and teacher directory maintenance, while other workflows use RPCs. The final migration must explicitly authorize only manager operations for these tables and avoid adding broad teacher/student/guardian direct table grants.
- Payroll period creation and receipt display also use direct table operations after or alongside RPCs; exact grants and manager-only RLS must be included and verified.
- The teacher, student, and guardian pages primarily call scoped RPCs; those RPCs must independently enforce assignment/ownership/link checks. Frontend filtering is not an authorization boundary.

### Status
Read-only catalog, policy, and source inspection only. No production table, policy, grant, function, record, or application deployment was changed.


## Ninth-pass four-name registration rule check
A read-only production constraint inspection found that `institute_applications.student_name` currently has only a minimum-length check (`char_length(btrim(student_name)) >= 5`); the live production schema does not yet enforce exactly four whitespace-separated name parts.
- Production currently has zero rows in `institute_applications`, so there are no existing application rows that would fail a prospective validation at the time of this check.
- The reviewed foundation source contains a proposed `NOT VALID` then `VALIDATE CONSTRAINT` four-part check using PostgreSQL whitespace splitting. It has not been applied.
- Before applying, verify the registration page's client-side validation and user-facing error handling so students receive a clear message instead of a generic database error. Then add the database constraint as a narrow, additive migration; do not change other application fields or existing academy registration.
- No production change was made in this pass.


## Follow-up registration form audit — 2027-01-01

- Inspected `institute-application.html` on the release-preparation branch.
- The browser already enforces exactly four whitespace-separated name parts and displays a clear Arabic validation message. The label is also explicitly “الاسم الرباعي”.
- The submitted student name is now normalized with `nameParts.join(' ')`, so extra/repeated whitespace is not persisted.
- Found and corrected a separate phone-validation defect: the JavaScript regular expression had an over-escaped digit token, so it was matching a literal backslash/d rather than nine digits. It now uses `/^07\d{9}$/` for both student and guardian numbers after digit normalization.
- Verified the committed source lines after the update. Commit: `4e40b0bf8c105da06e1223c03879618ee95457a1`.
- The database still does **not** enforce exactly four name parts in production. The proposed constraint remains review-only and has not been applied. This must be tested in a clean isolated Supabase sandbox before release; no production schema/data changes were made.
- No deployment, merge, or production Supabase mutation was performed.


## Additional registration validation pass — 2027-01-01 (late)

- A second inspection found a compatibility defect: both phone fields had native HTML `pattern="07[0-9]{9}"`, and `form.reportValidity()` runs before the JavaScript digit-normalization step. This meant Arabic-Indic/Persian-Indic digits were rejected by the browser before the existing normalization function could process them.
- Removed the native `pattern` attributes from the two phone fields. The existing submit handler now receives the entered digits, normalizes Arabic-Indic/Persian-Indic digits to ASCII, then validates the exact `07` + 9-digit format. Required fields and 11-character maximum remain.
- Static verification confirmed both native patterns are absent, digit normalization occurs before the phone regex check, the exactly-four-name check remains, and the normalized four-part name is submitted.
- Updated `docs/institute-student-approval-pgtap-cases.md` with explicit positive/negative tests for exactly four name parts (including repeated whitespace), UI validation, Arabic/Persian phone digits, and normalized submitted names.
- Source commits:
  - `3a87cc16d24e1dda401bb6e7b95882f8ae04e852` — phone input compatibility fix.
  - `9198b3a1cb21b56aaaee678a64592b44aa4ff26f` — registration test cases.
- These are source-level checks only, not live browser/E2E or database tests. No isolated Supabase sandbox has been created; creating a Supabase branch/project can incur charges and requires choosing/confirming the organization and cost. The existing registration-test project remains unsuitable for destructive or schema testing.
- No production Supabase DDL/data, live deployment, or branch merge was performed.


## Requirement correction — student names are four or more, not exactly four

The manager clarified that compound names are common and the registration rule is **at least four name parts**. Five or more parts must be accepted. Earlier checkpoint statements and test cases that said “exactly four” are superseded by this correction.

- Updated the registration page to reject only fewer than four parts and to show a clear Arabic message that compound names with additional parts are accepted.
- Updated the review-only database constraint to require `array_length(regexp_split_to_array(btrim(student_name), E'\\s+'), 1) >= 4`; renamed it to `institute_applications_student_name_min_four_parts_check`.
- Updated the pgTAP specification: four or more names pass; fewer than four fail; whitespace normalization is covered.
- Source commits:
  - `a111218f1f8e968bdc6e0b26ea5226dc37e82931` — registration UI rule.
  - `f8a3539b403484ce035d82ca627d75f8db885b8a` — review SQL rule.
  - `98f5e32acc0662d46b178df4c2399128e0b29d5b` — test specification.
- The review SQL remains unexecuted. Production database constraint, live deployment, and merge remain unchanged.


## Tenth-pass assessment ACL transaction-boundary fix — 2027-01-01

- Found that the final `REVOKE`/`GRANT` for `institute_list_manager_assessments_v2()` appeared after the review file's `ROLLBACK`, so the function definition was rolled back before its ACL statements were reached. This made the ACL statements invalid when the fragment was executed as written.
- Moved those ACL statements inside the review transaction, immediately before `ROLLBACK`, so the function exists when ACLs are applied during the review transaction. The subsequent rollback still intentionally removes all review changes; this remains a review-only artifact, not a deployable migration.
- Corrected registration test case 28 to say the submitted normalized name has at least four parts, consistent with the manager's clarified rule.
- No production SQL, live application, deployment, or merge was changed. These edits are source-review corrections only.


## Eleventh-pass receipt idempotency race fix — 2027-01-01

- Found a concurrency gap in `institute_post_student_receipt`: the idempotency key was checked before the student-membership row lock. Concurrent requests using the same key against different memberships could both pass the initial lookup and race at the unique constraint; same-membership requests also lacked an explicit key-level serialization guarantee.
- Added a transaction-scoped advisory lock derived from the UUID idempotency key before the existing lookup. This serializes lookup-and-insert for the same key globally, while the membership row lock continues to serialize FIFO allocation for receipts to the same student.
- Extended the finance test plan for same-key concurrent retries across same and different memberships, matching-payload replay, changed-payload rejection, and exactly one receipt/ledger event.
- Static source edit only. The SQL remains review-only and unexecuted; no production schema/data, deployment, or merge changed. The concurrency behavior must still be proven in the isolated database test suite.


## Twelfth-pass salary expense category consistency — 2027-01-01

- Reconciled the finance schema's `institute_expenses.category` check with the expense-posting RPC and the payroll workflow. The schema previously allowed `salaries`, while the expense RPC correctly rejected that category and directed salary payments through payroll.
- Removed `salaries` from the review schema's allowed general-expense categories so the table constraint and RPC agree. Employee salaries remain recorded only as frozen payroll periods plus payroll-payment records.
- Added a finance test requiring the database to reject direct `salaries` expense entries and preventing duplicate classification through both expense and payroll paths.
- Source-only review correction; no production DDL/data, deployment, or merge was performed. Isolated schema and RLS execution remains outstanding.


## Thirteenth-pass signed teacher payout enforcement gate — 2027-01-01

- Verified the manager browser code no longer calls the legacy immediate-post `institute_pay_teacher` RPC and uses prepare/confirm/cancel signed-voucher RPCs instead.
- Confirmed a separate review-only retirement fragment exists to revoke `EXECUTE` on the legacy RPC from `PUBLIC`, `anon`, and `authenticated`. It must be included in the same approved consolidated migration after the signed-voucher functions and only after checking no supported client still depends on the legacy RPC.
- Added a finance acceptance test that direct legacy RPC calls are denied and that preparing/printing a voucher does not create a payout, earnings allocation, or cash-ledger outflow. Only manager confirmation of the physically signed paper receipt may post the payout.
- This remains a release gate, not a production change. No SQL was executed and no live permissions were changed.


## Fourteenth-pass SQL consolidation dependency audit — 2027-01-01

- Identified competing canonical membership definitions: the foundation and canonical-membership proposal are aligned, while the older registration review defines incompatible membership and student-subject columns. The older conflicting table definitions must be excluded.
- Identified two different application-approval RPC names that need one authoritative implementation and exact UI signature reconciliation.
- Confirmed the teacher registration review creates objects already present in production and replaces a shared auth trigger; it cannot be replayed without live-definition reconciliation.
- Documented one canonical guardian-link model requirement, transaction-boundary extraction, dependency-ordered migration phases, and required preflight/RLS/financial gates in `docs/INSTITUTE-MIGRATION-CONSOLIDATION-PLAN-2027-01-01.md`.
- No consolidated migration has been generated or executed in this pass. No production schema/data, deployment or merge changed.


## Fifteenth-pass UI-to-schema consolidation refinement — 2027-01-01

- Compared the canonical membership CREATE TABLE bodies in the foundation and canonical-membership review files; they match. Consolidation must retain one definition, not both.
- Checked current manager RPC call sites: the UI calls `institute_approve_student_application` and `institute_reject_student_application`; it does not call the older `institute_approve_application` fragment. The foundation approval family is the current candidate to retain.
- Checked guardian RPC call sites: the manager uses `institute_review_guardian_link`, `institute_revoke_guardian_link`, and `institute_list_manager_guardian_links_v2`; parent reads use scoped guardian result/fee/receipt RPCs. The intended table candidate is `institute_guardian_student_links`; the separate `institute_guardian_links` review is a competing older model and is excluded unless compatibility evidence appears.
- Refined `docs/INSTITUTE-MIGRATION-CONSOLIDATION-PLAN-2027-01-01.md`. Static source review only; no SQL execution, production mutation, merge or deployment.


## Sixteenth-pass duplicate finance-options RPC fix — 2027-01-01

- Found two definitions of `institute_list_manager_finance_options_v2()`. The older finance-read definition returned students and teachers only; the employee-capable definition returned students, teachers and active employees, which the current manager UI explicitly consumes to populate payroll employee selection.
- Removed the older duplicate function and its ACL statements from `institute-manager-finance-read-v2-review.sql`. Kept the employee-capable definition as the single authoritative source in `institute-manager-finance-options-employees-v2-review.sql`.
- Documented the dependency and source-of-truth choice in `docs/INSTITUTE-MIGRATION-CONSOLIDATION-PLAN-2027-01-01.md`.
- Source-level correction only. No production SQL, merge, deployment or database testing occurred.


## Seventeenth-pass duplicate approval and timetable RPC cleanup — 2027-01-01

- Found `institute_approve_student_application` duplicated in the phase-1 foundation and focused student-approval review. Kept the focused approval RPC as the authoritative definition and removed the duplicate function/ACL from the foundation while retaining manager rejection and trusted teacher-membership functions.
- Found `institute_update_group_session_v2` and `institute_cancel_group_session_v2` duplicated in the lifecycle and audit review files. The lifecycle copies did not append audit rows; the audit copies do. Removed the older non-audited duplicate implementations and marked the audit-aware file as the sole authoritative update/cancel implementation.
- Added both decisions to the consolidation plan. Static source changes only; no database execution, merge or deployment.


## Pass 18 — assessment ACL placement and identity/guardian dependency review

- Fixed the group-assessment review SQL ordering: manager-assessment reader REVOKE/GRANT statements now execute within the review transaction before its final ROLLBACK, rather than after rollback. File SHA: `135bde53881c4952853b1d03f06835c40de16b4f`.
- Read-only production catalog inspection confirmed `handle_new_student()` already skips server-created institute-teacher Auth users and preserves the four-or-more-name, 11-digit phone, and student profile insert logic. Keep the live function and `on_auth_user_created` trigger unchanged; do not apply the duplicate review definition.
- Confirmed guardian RPCs and storage draft use `institute_guardian_student_links`; the verified-current and pending partial unique indexes are complementary. The assembled migration must create the table and both indexes before dependent RPCs. Guardian data reads remain blocked until exact identity-scoped read functions and tests are complete.
- This pass was static source review plus read-only production catalog inspection. No production DDL, DML, ACL or trigger changes; no deployment or merge.


## Pass 19 — attendance and teacher-note authorization hardening

- Updated `institute_list_group_attendance_v2` so non-manager teacher/student/guardian reads require the rostered student membership to be approved. Manager access remains unchanged. File SHA: `4e897777df7210c70e2a523efe70a891dea22791`.
- Updated `institute_archive_teacher_note_v2` so a non-manager must be the currently assigned teacher with active teacher account/record and approved teacher membership. File SHA: `996e7ffc65f5e04db6b8dfac38e135c680d8467d`.
- Identified a blocking schema mismatch: v2 attendance RPCs write to `institute_attendance_records`, but its storage-draft `session_id` FK points to v1 `institute_timetable_sessions`, while v2 sessions live in `institute_timetable_sessions_v2`. This requires explicit final migration design and preflight; do not assume inserts will work.
- Marked the legacy attendance RPC fragment as superseded by v2 and excluded from the v2 release candidate. Note audit table must precede save/archive/read RPCs.
- Static source review only. No production database changes, merge, or deployment.


## UI and operational readiness pass — 2027-01-01

### Verified source-level observations
- Manager browser code directly reads/writes selected academic tables (memberships, classes, teachers, subjects, class assignments, student-subject assignments, payroll periods, and receipts). These direct calls require explicit table grants and manager-only RLS policies; RPC name coverage alone is not sufficient. The final ACL matrix must be generated from every `db.from(...)` call in `institute.js`, not just RPCs.
- Student and guardian pages contain real Supabase calls for finance, assessments, timetable, attendance, notes, and verified children, but their ability to work depends on the corresponding v2 RPCs being installed with exact signatures and matching return columns. The source pages cannot function against the current production project because the canonical institute membership table and institute RPC family were absent in the earlier read-only production catalog inspection.
- The parent page correctly gates children behind `institute_list_my_verified_children_v2`; this is a source-level design check, not proof that guardian-link authorization works in a live database.
- The teacher page includes a required-first-login password change screen and a separate dashboard, but the current UI still contains placeholder/unfinished areas. It is not yet an end-to-end validated teacher workflow.
- Fixed one navigation issue in `institute-teacher.html`: the back link previously pointed directly to `institute.html` (manager dashboard). It now returns to `institute-portal.html`. This is navigation hygiene only and is not an authorization boundary.

### Additional blocking checks
- Attendance v2 remains blocked by the v1 foreign key on `institute_attendance_records.session_id`; do not enable attendance marking until the v2 FK strategy and existing-data handling are implemented and tested.
- The academic organization script's `CREATE TABLE IF NOT EXISTS` clauses do not validate pre-existing object shape. Final migration must fail closed on mismatched columns/types/constraints, and must not assume existing teacher-account tables match the proposed definitions.
- The proposed teacher registration fragment contains `CREATE TABLE IF NOT EXISTS` definitions for teacher applications/accounts/logins even though those objects already exist in production. Exclude table creation and preserve the live `handle_new_student()` trigger/function; use a separately reviewed provisioning change only if required.
- Finance UI still has direct table reads after receipt posting and direct payroll-period insertion. These must be explicitly included in the RLS/grant audit and tested as manager-only; do not assume RPC-only access.
- No real collection, teacher payout, attendance, exam mark entry, or guardian production test is authorized by this source pass. Finance and academic workflows remain blocked until a dedicated isolated project is available and the consolidated migration passes database and browser tests.

### Current release decision
NOT READY FOR LIVE INSTITUTE TESTING. The next valid test is an isolated end-to-end rehearsal after resolving the migration blockers. No production database changes or deployment were made in this pass.


## Live Phase 1 applied — 2027-01-01
Owner explicitly approved beginning the real production institute setup. Applied Supabase migration `institute_phase1_membership_and_student_approval_20270101` to production project `zgaedqrrbneesvlsuylp`.

### Objects added / enabled
- Canonical `public.institute_memberships` table with four membership types, approval metadata constraints, unique application/teacher-year links, RLS enabled, and owner-or-manager SELECT policy.
- Database-level four-or-more-name check on `public.institute_applications`; preflight found no existing application rows violating it.
- Manager-only RPCs: `institute_list_manager_applications_v2`, `institute_get_manager_dashboard_metrics_v2`, `institute_approve_student_application`, `institute_reject_student_application`.
- All four RPCs use SECURITY DEFINER with empty search_path, revoke PUBLIC/anon execution, grant authenticated execution, and check `public.is_institute_admin()` inside the function.

### Post-migration verification
- Membership table exists; RLS enabled and one SELECT policy exists.
- Four RPCs exist with expected argument signatures and empty search_path.
- `anon` cannot execute these RPCs; `authenticated` can invoke them but each function independently checks manager authority.
- Four-name constraint exists with expected expression.
- Security Advisor still reports pre-existing academy SECURITY DEFINER and no-policy findings. The new manager-only RPCs are also counted by the generic authenticated SECURITY DEFINER lint; the actual function bodies contain manager checks. Do not blanket-revoke authenticated EXECUTE, which would break the intended manager UI.
- No student/application/teacher/finance records were inserted or changed by this migration.

### Immediate operational blockers
- Production has one active teacher record and it is for English only; no teacher account mapping exists yet. Student application UI previously required a preferred teacher for every selected subject. Release-prep branch now allows the preferred teacher to remain empty so applications can be submitted and the manager can assign teachers later. This UI change is on the release-prep branch only and has not been deployed.
- The full manager UI still calls additional class, teacher-account, guardian, finance, receipt, payroll, and assessment RPCs that have not yet been installed. Those panels are not ready for live transactions.
- This Phase 1 is not a claim that the institute is fully operational. Next: validate manager browser access to the new application list/metrics, then implement and verify academic class management and teacher account mapping. Finance remains disabled until its separate audited workflow is complete.


## Live Phase 2 applied — academic classes and subject catalogue
Applied Supabase migration `institute_phase2_academic_classes_and_subjects_20270101` to production project `zgaedqrrbneesvlsuylp`.

- Created the canonical seven-subject catalogue for both institute stages (14 catalogue rows).
- Created academic classes with stage/gender/branch validation, capacity 1–60, and a normalized unique section identity index.
- Created historical class assignment and student-subject assignment tables with one-current-assignment uniqueness rules.
- Enabled RLS on all four new tables, revoked direct API privileges, and added manager-only policies.
- Installed the exact class-manager RPCs called by `institute.js`: list classes, create class, update capacity, and change class status.
- Verification: 14 subject rows / 7 distinct subjects; no class records were seeded; all four tables have RLS and manager-only policies; manager class-list RPC returns an empty list as expected before classes are created. A simulated non-manager call was rejected by the manager check.
- No student, teacher, class, or financial records were fabricated.

## Student registration form refinement
On the release-prep branch, preferred teacher selection is now optional. A student can request subjects even if no teacher is currently active for a subject; the manager must assign an eligible teacher later before academic allocation. Existing available preferences are still recorded. This change has not been deployed to the live website.


## Live Phase 3 applied — teacher account administration and provisioning
Applied migration `institute_phase3_teacher_account_admin_and_membership_20270102` to production Supabase project `zgaedqrrbneesvlsuylp`.

- Added partial unique index enforcing at most one active teacher mapping per Auth user; preflight found no conflicting active mappings.
- Added append-only `institute_teacher_account_events` audit table for activation/deactivation changes, with direct API access revoked.
- Installed manager-only RPCs `institute_list_manager_teacher_accounts_v2` and `institute_set_teacher_account_active`.
- Installed `institute_ensure_teacher_membership` for service_role only. It checks the supplied manager against `institute_admins`, verifies active teacher/account mapping, and creates or safely returns the approved 2026-2027 teacher membership. It is not callable by anon/authenticated.
- Verified exact function signatures and EXECUTE ACLs; manager list currently returns zero mappings, as expected. Non-manager class/teacher mapping reads were blocked in simulated JWT checks.

## Edge Function aligned with the one-subject-per-teacher rule
- Production Edge Function `institute-teacher-requests` advanced from version 2 to version 3, deployed from the release-prep branch source.
- Version 3 validates one subject per teacher application, provisions one teacher record and one active account mapping, and calls the service_role-only `institute_ensure_teacher_membership` before finalizing approval.
- The function retains manager authentication via `institute_admins`, CORS allowlist, rate-limited public teacher applications, temporary password generation, and must-change-password metadata.
- If final approval is ambiguous after membership creation, provisioned records are preserved for manager reconciliation rather than deleted.
- No teacher application was submitted and no Auth teacher account was created during deployment.

## Remaining release boundary
- The release-prep branch has not been merged/deployed to the public website. Do not assume the live website contains the latest student-form change or every manager UI improvement.
- Finance, teacher roster, guardian, attendance, assessments, and receipt workflows are still separate pending migrations and must not be used for live money or student attendance until their schema/RPC/role checks are completed.


## Live Phase 4 applied — student class and subject allocation
Applied migration `institute_phase4_student_class_and_teacher_assignment_20270102` to production.

- Installed manager-only atomic `institute_assign_student` and `institute_transfer_student` RPCs using the canonical membership, class, subject, and assignment tables created in Phase 2.
- Both functions validate approved student membership, approved application, academic year, stage, gender, branch, active class capacity, selected subjects, and duplicate subject IDs.
- Tightened teacher eligibility: an assigned teacher must have an active teacher record, active account mapping, and approved teacher membership for the same academic year. A teacher without a verified account cannot be assigned to students.
- Both functions are SECURITY DEFINER with empty search_path; PUBLIC/anon execution revoked; authenticated execution is granted only with an internal manager check.
- Verified exact signatures, function security mode, grants, and that both functions contain the active account + approved teacher-membership validation.
- Simulated non-manager allocation attempt was blocked. No real student or class assignments were created because there are currently no approved student memberships.


## Public manager UI compatibility check — 2027-01-02
Compared the current `main` branch `institute.js` RPC calls against live production PostgreSQL:
- The initial manager dashboard dependencies are present: manager authorization, applications list/approve/reject, dashboard metrics, teacher directory (existing table policy), teacher account list/activation, and class list/create/capacity/status. Teacher applications use the deployed Edge Function v3.
- The production-main manager JS has 31 distinct RPC names; 19 remain unavailable in production. These are in guardian, finance, payroll, receipts, and assessment panels, plus student transfer/teacher linking actions. Those panels must remain untested/unavailable until their reviewed dependencies are installed.
- The legacy `institute_pay_teacher` RPC called by current `main` is not present in production, so the old immediate payout action cannot post a payment. Keep finance/payout actions out of today's test.
- Core dashboard initial-load RPCs are present, so the manager can test the dashboard, teacher directory/account list, teacher application list, and class list without touching the unfinished finance/guardian/assessment workflows.

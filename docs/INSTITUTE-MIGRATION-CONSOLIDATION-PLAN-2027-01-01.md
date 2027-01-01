# Institute migration consolidation — structural blockers and dependency plan

Date: 2027-01-01
Branch: `institute-release-prep-2027-01-01`
Status: static source review only. Not a deployable migration.

## Executive finding

Do not concatenate the current review SQL files or execute them in sequence as-is. They contain competing table definitions, multiple transaction boundaries, old/new RPC names, and objects that already exist in production. A single release migration must be assembled from one authoritative schema per object, with explicit production preflight assertions and isolated integration tests.

## Canonical membership decision

Use the multi-type membership schema in `institute-phase1-foundation-review.sql` as the proposed canonical shape, subject to final compatibility review. The membership table in `institute-canonical-membership-table-review.sql` is a matching/near-duplicate schema reference, not a second migration to run. Do not run both.

The legacy `institute-registration-review.sql` defines a materially different student-only membership shape:
- requires `application_id` for every membership;
- omits `teacher_id`, `approved_at` flexibility and the canonical multi-role source check;
- uses `student_membership_id` and `teacher_membership_id` in its subject table, whereas the academic organization model uses `membership_id` and `teacher_id`.

That legacy registration file is not compatible with the academic/finance RPC set and must not be included in the consolidated migration. Reconcile its student application fields and policies with the canonical application table separately; do not create its membership or subject tables.

## Confirmed collision / dependency findings

1. **Membership table duplication:** phase-1 foundation and canonical membership-table files both create `public.institute_memberships`. The canonical file is a schema proposal; foundation also contains the student-name constraint and other first-phase setup. Only one canonical membership CREATE TABLE may survive.
2. **Registration schema drift:** `institute-registration-review.sql` creates older incompatible membership and student-subject columns. Exclude its conflicting table definitions and adapt only verified application-registration behavior.
3. **Academic organization:** `institute-academic-organization-review.sql` uses `CREATE TABLE IF NOT EXISTS`; this does not validate the shape of existing tables. The final migration needs preflight checks for required columns, types, foreign keys and constraints before adding dependent RPCs.
4. **Approval RPC mismatch:** `institute-approval-workflow-review.sql` defines `institute_approve_application`; phase-1 foundation defines `institute_approve_student_application`. They are not interchangeable by name or presumed return behavior. Select one authoritative manager approval RPC and update every UI caller to its exact arguments and result.
5. **Teacher identity:** `institute-independent-teacher-registration-review.sql` creates teacher application/account/login tables that already exist in production. Do not replay those CREATE TABLE statements. Its `handle_new_student` trigger replacement must be reconciled with the live function and trigger definition, not applied blindly.
6. **Teacher roster identity:** `institute-teacher-identity-roster-review.sql` ends with COMMIT despite its review status. Extract only reviewed definitions; never execute it as a harmless inspection file.
7. **Transaction wrappers:** review files mix BEGIN/COMMIT, BEGIN/ROLLBACK and unwrapped fragments. Extract definitions into a single outer transaction; remove all inner transaction boundaries from the consolidated migration.
8. **Financial workflow:** finance tables/RPCs depend on canonical membership, academic subject assignment, teacher identity, and manager authorization. They must come after those objects and after exact preflight checks.
9. **Voucher workflow:** the signed teacher payout voucher RPCs and legacy payout retirement must be included together. Retiring the old payout function before the new functions exist would break the UI; leaving the old function callable would bypass paper signature acknowledgement.
10. **Guardian model:** `institute_guardian_student_links` and the older `institute_guardian_links` are different models. Do not merge them or run both. Select the guardian/student membership link model used by the current guardian RPC/UI and verify all columns and RLS.

## Proposed migration order

1. Preflight: verify project ID, existing object definitions, extensions, roles, auth triggers, policies, and current row counts. Abort on unexpected shape.
2. Foundation: name constraint (four or more parts), canonical multi-type memberships, indexes and manager identity helper only after exact live-definition comparison.
3. Registration and approval: application schema compatibility, one authoritative manager approval RPC, application-to-membership atomicity.
4. Teacher identity: reconcile existing account/application/login tables and trigger behavior; add only missing compatible columns/constraints.
5. Academic organization: subjects, classes, class assignments, student-subject snapshots and manager-only assignment/transfer RPCs.
6. Guardian links: one canonical link table, verification flow and scoped read RPCs.
7. Academic operations: timetable, attendance, notes, assessments, result and audit RPCs, ordered by table dependencies.
8. Finance foundation: fee rules, fee snapshots, receipts, allocations, credit, earnings, payouts, employees/payroll, expenses, ledger and audit tables.
9. Finance RPCs and reporting: receipt posting, monthly fee/credit application, expense/payroll/payout operations, manager/teacher/student/guardian reads.
10. Signed payout vouchers and legacy RPC retirement in the same transaction.
11. ACL/RLS hardening: exact grants, policy inventory, function EXECUTE ACLs and role-based tests.
12. Postflight: verify expected objects, no unexpected public/anon grants, no duplicate policy/function definitions, and accounting reconciliation.

## Required gates before any execution

- A dedicated empty isolated Supabase project or approved isolated database branch; the existing registration-test project is not an empty institute sandbox.
- A reviewed, complete SQL artifact with one definition per object and no review-only rollback markers.
- Preflight assertions for all existing production institute tables, especially teacher identity tables.
- Exact UI-to-RPC signature and return-shape audit, not only name-level matching.
- pgTAP/RLS tests for manager, teacher, student, guardian, ordinary authenticated user and anon.
- Concurrency tests for receipt idempotency, fee/credit application, payouts, expenses, payroll and reversals.
- Financial reconciliation and paper voucher print test.
- Explicit manager approval before any production DDL, merge or deployment.

## Scope of this pass

This report documents source collisions and dependency ordering only. It does not create or execute a migration, change production Supabase, merge branches or deploy the institute.


## UI-to-schema selection refinements

- The foundation and canonical membership-table definitions were compared after whitespace normalization and match exactly. Keep one copy only; do not replay both.
- The manager UI currently calls `institute_approve_student_application` / `institute_reject_student_application`; this makes the foundation approval family the appropriate candidate, while the older `institute_approve_application` fragment is not currently called by that UI.
- The manager UI currently calls `institute_review_guardian_link`, `institute_revoke_guardian_link`, and `institute_list_manager_guardian_links_v2`. The parent UI reads scoped guardian results, fee summary and receipts. This confirms the membership-based `institute_guardian_student_links` model is the intended candidate; the older `institute_guardian_links` table is a competing model and must be excluded pending explicit compatibility evidence.


## Finance options RPC — authoritative definition

The manager UI consumes student, teacher and employee option rows. `institute-manager-finance-options-employees-v2-review.sql` is the authoritative definition because it includes all three option types. The older duplicate definition in `institute-manager-finance-read-v2-review.sql` returned only students and teachers and could silently overwrite the employee-capable version depending on assembly order. That duplicate function definition and its ACL statements have been removed from the finance-read fragment; finance dashboard and monthly report functions remain there. Consolidation must include exactly one `institute_list_manager_finance_options_v2()` definition, the employee-capable version.


## Duplicate approval and timetable lifecycle definitions

- `institute_approve_student_application` was defined both in the foundation and the focused student-approval RPC review. Retain the focused `institute-student-approval-rpc-review.sql` definition as the single approval implementation; remove the duplicate definition and ACL statements from the foundation fragment. Keep `institute_reject_student_application` and `institute_ensure_teacher_membership` in the foundation.
- `institute_update_group_session_v2` and `institute_cancel_group_session_v2` were defined both in the timetable lifecycle and timetable audit fragments. The lifecycle-only versions updated/cancelled sessions without writing the audit record. Retain only the audit-aware definitions from `institute-group-timetable-audit-v2-review.sql`, which record the change in the same transaction; remove the older duplicate implementations from the lifecycle fragment.
- The consolidation order must include the base timetable table first, then the audit-aware lifecycle implementation. Never allow a later non-audited definition to overwrite it.


## Assessment ACL transaction correction and trigger comparison

- Corrected `institute-group-assessments-v2-review.sql`: the manager-assessment reader ACL statements previously appeared after the file's final `ROLLBACK`, so they could never be exercised in the review transaction. They now appear before the final rollback. This is a source-review correction only; the review file remains non-deployable and still ends in rollback.
- Read the live production definition of `public.handle_new_student()` and its `on_auth_user_created` trigger using catalog introspection. The live function already contains the early return for `raw_app_meta_data.account_type = 'institute_teacher'`, the four-or-more-name validation, the 11-digit phone normalization, and the existing profile insert behavior. The teacher-registration review file's proposed function body matches those observed behaviors; do not replay or replace the trigger/function during institute migration unless a later exact diff proves a required change. Preserve the live trigger unchanged.
- Guardian storage and RPC source use the same canonical `institute_guardian_student_links` table and compatible columns. The storage file's unique verified-current index and the RPC file's pending-request partial unique index are complementary. Keep the pending index before the RPC in the assembled migration, and retain the advisory lock in the request RPC. Guardian reads remain a separate release gate: require verified, unrevoked link plus approved same-year memberships and exact caller identity.
- No production schema or data was changed by these checks.


## Attendance and teacher-note authorization refinements

- The v2 attendance write/read RPCs use `institute_timetable_sessions_v2` and `institute_timetable_session_students_v2`, but the storage foundation's `institute_attendance_records.session_id` FK still points to the older `institute_timetable_sessions` table. The v2 attendance insert therefore cannot be considered executable until the final migration explicitly resolves this FK/table design (prefer a clean v2 attendance table or a reviewed constraint migration with preflight and data-preservation checks). Do not assume the existing unique constraint alone makes the v2 path compatible.
- The legacy `institute-attendance-rpcs-review.sql` targets the earlier timetable schema. Exclude those old mark/correct functions from the v2 release set; use only `institute_mark_group_attendance_v2` and `institute_correct_group_attendance_v2` after their dependencies are reconciled.
- Tightened `institute_list_group_attendance_v2`: non-manager reads now require the rostered student membership to remain approved before teacher, student, or guardian access is considered. Manager read remains available. This closes the suspended-student exposure in teacher/guardian paths.
- Tightened `institute_archive_teacher_note_v2`: non-manager archive now requires the actor to be the currently assigned teacher, an active teacher account/record, and an approved teacher membership. A stale or deactivated teacher mapping alone is no longer sufficient.
- Note dependency order: create `institute_teacher_notes` storage first, then `institute_teacher_note_audit_v2`, then the save/archive/read RPCs. The save-note RPC writes the audit event in the same transaction. Keep the manager-only audit reader separate from student/guardian note reads; manager-only notes must never be returned to students/guardians.
- Remaining required tests include the v1-to-v2 attendance FK migration, suspended student read denial, teacher transfer/deactivation archive denial, guardian revocation races, and audit atomicity.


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

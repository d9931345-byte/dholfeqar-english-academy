# Live Supabase Institute access-control preflight — 2027-01-03

## Scope and safety

Read-only inspection of the connected project `DHOLFEQAR-ACADEMY` (`zgaedqrrbneesvlsuylp`), PostgreSQL 17.12. No SQL writes, migrations, account changes, data changes, merge, or deployment were performed. This report records the live database state observed during this inspection; it is not a deployment approval.

## Project and Edge Function inventory

- Project status: `ACTIVE_HEALTHY`.
- Live public Institute tables include applications, memberships, classes, class assignments, registration requests/settings, subjects, student-subject assignments, teacher records, teacher-account mappings, teacher applications/logins/account events, and isolated finance-test tables.
- The live Edge Function inventory returned only `student-auth` and `send-push-notification`. Neither `institute-student-registration` nor `institute-teacher-requests` is present in the live function inventory.
- This independently confirms the two Institute UI endpoints are not backed by a deployed function with those names in the inspected project.

## Live RLS policy inventory

All listed `institute_*` base tables inspected have RLS enabled. However, RLS enabled is not equivalent to a complete role model.

| Live table | Policies | Finding |
|---|---:|---|
| `institute_admins` | 1 | Authenticated user can read own manager row |
| `institute_applications` | 3 | Applicant own insert/select; manager select/update |
| `institute_class_assignments` | 1 | Manager ALL only; no teacher/student read policy |
| `institute_classes` | 1 | Manager ALL only; no teacher/student read policy |
| `institute_memberships` | 1 | Own or manager SELECT |
| `institute_registration_requests` | 1 | Manager SELECT only |
| `institute_student_subjects` | 1 | Manager ALL only; no student/teacher read policy |
| `institute_subjects` | 1 | Manager ALL only |
| `institute_teacher_accounts` | 2 | Manager SELECT and active own-account SELECT |
| `institute_teachers` | 4 | Manager insert/update/delete; active rows or manager SELECT |
| `institute_registration_settings` | 0 | RLS enabled, no policies |
| `institute_teacher_applications` | 0 | RLS enabled, no policies |
| `institute_teacher_logins` | 0 | RLS enabled, no policies |
| `institute_teacher_account_events` | 0 | RLS enabled, no policies |
| `institute_finance_test_runs` | 0 | RLS enabled, no policies |
| `institute_finance_test_students` | 0 | RLS enabled, no policies |
| `institute_finance_test_receipts` | 0 | RLS enabled, no policies |

No-policy tables with RLS deny ordinary API access by default, but their intended access path and grants still need review. Do not add broad policies simply to make the UI work.

## Live SECURITY DEFINER findings

The live security advisor reports:

- 5 SECURITY DEFINER functions executable by `anon`, including `institute_get_registration_deposit_v1()`. The deposit getter returns the configured deposit amount and may be intentionally public, but its exposure should be explicitly accepted and its return value limited to that non-sensitive setting.
- 38 SECURITY DEFINER functions executable by `authenticated`; the list includes Institute approval, class assignment, deposit confirmation, registration deletion, manager dashboard metrics and teacher dashboard functions.
- The inspected Institute manager functions generally contain explicit `auth.uid()` plus `is_institute_admin()` checks in their bodies. This is useful defense, but the broad authenticated EXECUTE grants are still a hardening item: restrict grants to intended callers and verify every overload and function body, rather than relying on names or UI visibility.
- The live function `institute_ensure_teacher_membership` contains a hard-coded academic year `2026-2027`, inconsistent with the 2027 cohort requirement. It is restricted to postgres/service_role execution, but the stale year is still a live implementation defect.
- The live `institute_create_class_v2` accepts a capacity parameter and defaults it to 25, conflicting with the agreed six fixed sections with no 25-student capacity model. The older class-management model must not be treated as the final agreed structure.
- The live `institute_delete_class_v2` deletes class assignment rows before deleting a class. This is incompatible with the requirement to preserve historical teacher/student assignment records and needs replacement with audited archive/deactivation semantics before use.
- The live `institute_delete_registration_request_v1` performs a hard delete. This conflicts with the agreed retention/audit model for rejected, accepted, paid, or linked applicants. Do not expose as a general manager queue action.

## Security advisor findings

The current security advisor check completed and reported:

- 5 anon-executable SECURITY DEFINER functions.
- 38 authenticated-executable SECURITY DEFINER functions.
- Leaked-password protection disabled.
- 9 RLS-enabled tables with no policies, including the Institute registration settings, teacher applications/logins/account events, and finance-test tables.

Advisor warnings are findings for triage, not proof that each function is exploitable. Each function requires body, grant, ownership, and caller-path review. Do not make blanket grant changes without confirming Academy dependencies.

## Portal privacy and operational conclusion

- The live RLS inventory does not show direct teacher/student SELECT policies for class assignments or student-subject assignments. The intended safe route should be narrow SECURITY DEFINER/INVOKER read models with explicit caller checks, not broad table SELECT.
- Guardian-to-student link tables and child-scoped guardian read policies/RPCs were not evidenced in this Institute table inventory. Parent data access must remain disabled until the verified-link model exists and is tested.
- The current live database contains legacy Institute objects and does not yet match the feature-branch fixed-section/2027 design. Branch migrations and UI code do not prove live deployment.
- No authenticated role simulation was performed in this preflight; policy outcomes were inspected from catalog metadata and function definitions only. A later isolated role test phase is required.

## Required next steps before any production change

1. Reconcile the live legacy Institute schema with the agreed 2027 fixed-section model and explicitly retire obsolete class/capacity/deletion paths.
2. Build and review the dedicated registration and teacher-request Edge Functions; deploy only after explicit approval and contract tests.
3. Replace hard deletion with audited cancellation/archival and preserve historical assignments.
4. Review all 43 reported SECURITY DEFINER exposure cases, including overload-specific ACLs, owners, search_path, manager checks, and exact callers; tighten grants only after dependency mapping.
5. Resolve stale 2026-2027 teacher membership logic and the public deposit getter exposure.
6. Implement the verified guardian-link schema and child-scoped read model before enabling parent access.
7. Run isolated tests as anon, unrelated authenticated user, student, teacher, guardian, and manager. No production data should be used for test fixtures.

## Execution record

Read-only calls only: project metadata, table inventory, Edge Function inventory, security issues, `pg_policies`, and `pg_proc` metadata/definitions. No INSERT, UPDATE, DELETE, DDL, migration, deployment, or test-account creation was performed.

# SECURITY DEFINER function exposure review — 2027-01-03

## Scope

Read-only catalog inspection of public-schema SECURITY DEFINER functions in live Supabase project `zgaedqrrbneesvlsuylp`. The inventory query returned 38 distinct function signatures with EXECUTE available to `authenticated` and/or `anon`. Five signatures are callable by `anon`; all 38 are callable by `authenticated`. These are distinct function signatures, not a claim that 43 unique functions exist.

No function ACL, body, owner, or database object was changed. The review is a preflight, not a penetration test or authenticated role simulation.

## Exposure inventory

### Public anonymous execution — five signatures

| Function | Current behavior / exposure | Assessment |
|---|---|---|
| `get_quick_question_leaderboard()` | Returns top-20 public leaderboard with first name masked to a first token plus bullets | Intentional public feature may be acceptable; retain only if public leaderboard is desired |
| `get_quick_question_leaderboard_by_stage(text)` | Returns leaderboard rows with full `profiles.full_name` for a supplied stage | **Privacy issue:** public endpoint exposes full student names; should return a masked display name or require authenticated/approved student access |
| `get_quick_question_state(uuid,text)` | Reads public published question results and vote state; answer key returned only to a matching prior voter | Public interaction endpoint; review token entropy/abuse and confirm quiz answer reveal timing |
| `submit_quick_question_answer(uuid,int[],text)` | Accepts anonymous visitor token and authenticated votes; validates options and awards points only to approved students | Public write endpoint by design; add/verify rate limiting and robust uniqueness under concurrent submissions |
| `institute_get_registration_deposit_v1()` | Returns only configured registration deposit integer | Low sensitivity if public disclosure is intended; explicitly document public access and ensure no extra settings are returned |

No other inventoried signature had `anon` EXECUTE.

## Authenticated execution — grouped review

All 38 signatures have authenticated EXECUTE. The following groups were inspected for caller checks and data scope.

### Academy student-scoped functions
- `create_payment_request`: derives student identity from `auth.uid()`, checks approved student role, published paid course, and duplicate active/pending requests. Manager approval remains in separate function. Keep authenticated access.
- `get_academy_exam_questions`, `save_academy_exam_draft`, `start_academy_exam`, `submit_academy_exam`: inspected bodies bind attempts to `auth.uid()`, validate approved student/stage and attempt status. Keep authenticated access; continue separate review of malformed JSON/UUID casts, duplicate answer IDs, timing edges and concurrency.
- `get_academy_exam_review`: checks authenticated caller and restricts attempt to owner or Academy admin. Keep only if the returned correct answers/feedback are intentionally available to the attempt owner after submission.
- `grade_academy_exam_essay`: body explicitly requires Academy admin; retain authenticated grant only if admin guard remains complete.
- `review_payment_request`: body requires `is_admin()`, locks pending request, accepts only approved/rejected and creates enrollment on approval. Keep authenticated grant with admin check; verify all callers and transaction behavior.
- `admin_delete_student`: body requires admin but performs cascading account and student-data deletion, including Auth user deletion. High-impact operation; keep admin-only and require confirmation/audit/retention safeguards. This is Academy scope, not Institute work.
- `archive_academy_exam_and_delete`: admin-only; archives grades then deletes attempts/questions/exam. Keep admin-only; verify archive completeness and audit trail.
- `admin_delete_quick_question`: admin-only; adjusts scores and deletes question. Keep admin-only; verify vote/score correction under concurrent activity.
- `get_quick_question_participant_count`: explicitly checks `is_admin()`; manager-only behavior is appropriate.

### Institute manager-scoped functions
The following live functions were inspected and include explicit `auth.uid()` plus `is_institute_admin()` checks in their bodies:
- `institute_approve_student_application`
- `institute_assign_student`
- `institute_confirm_registration_deposit_v1`
- `institute_delete_class_v2`
- `institute_delete_registration_request_v1`
- `institute_get_manager_dashboard_metrics_v2`
- `institute_link_accepted_registration_to_existing_student_v1`
- `institute_list_manager_applications_v2`
- `institute_list_manager_classes_v2`
- `institute_list_manager_teacher_accounts_v2`
- `institute_list_registration_requests_v1`
- `institute_manager_set_registration_deposit_v1`
- `institute_reject_student_application`
- `institute_review_registration_request_v1`
- `institute_set_class_capacity_v2`
- `institute_set_class_status_v2`
- `institute_set_teacher_account_active`
- `institute_transfer_student`

These are not automatically approved for the new Institute design. The following implementation defects remain:
1. `institute_delete_class_v2` deletes class-assignment history before deleting the class. Retire; replace with audited archive/deactivation preserving assignment rows.
2. `institute_delete_registration_request_v1` hard-deletes request rows. Retire from ordinary manager workflow; use audited withdrawal/cancellation preserving payment and decision history.
3. `institute_create_class_v2` and `institute_set_class_capacity_v2` implement configurable capacity, with create default 25. This conflicts with the six fixed section model and no 25-student limit. Do not use for the final 2027 model.
4. `institute_assign_student` and `institute_transfer_student` use the legacy class-capacity and class model. The newer fixed-section assignment migration must be reconciled and tested before choosing the canonical path.
5. `institute_list_registration_requests_v1` returns the full registration-request row, including home address and guardian/student contact fields. Its manager guard is appropriate, but the read projection should remain manager-only and bounded; never reuse it for teacher/student/guardian portals.
6. `institute_get_manager_dashboard_metrics_v2` and manager list functions are correctly manager-gated in their inspected bodies; still verify exact result columns and prevent accidental overexposure via future overloads.

### Institute teacher-scoped function
- `institute_get_teacher_dashboard_v1()`: authenticated execution is expected for teacher portal, but the function body and current active teacher membership/assignment filtering must be validated against the final year-2027 canonical schema. No direct table grants should be added to make the dashboard work.

### Shared helper and test function
- `is_admin()`: returns whether current `auth.uid()` has profile role admin. Authenticated execution is expected for other guarded functions; it exposes only a boolean and does not itself grant data access.
- `institute_get_finance_test_dashboard_v1()`: authenticated execution is present. This is a test-only function; verify that it returns only synthetic test data and never real student/finance rows. Do not expose it through production manager/teacher/student dashboards.

## Search path and ownership observations

- The inspected functions are owned by `postgres`.
- Most use an empty search_path and schema-qualify object references, which is a safer pattern.
- The two quick-question public endpoints using `search_path=public, auth` need a targeted review for object shadowing and should use schema-qualified references consistently. Public execution is intentional only for the public quiz/poll interaction.
- The masked public leaderboard uses `search_path=public`; change to empty path plus fully-qualified references if refactoring. Do not perform a blanket replacement without compiling and regression testing.
- Authenticated EXECUTE does not by itself mean every authenticated user can perform the action: body-level checks are present in many functions. However, grants should be least-privilege and reviewed alongside all app callers, especially when function bodies evolve.

## Priority decisions

### P0 — address before enabling public Institute registration
- Confirm public deposit getter returns only the approved amount.
- Keep Institute registration intake disabled until the dedicated Edge Function and request validation are deployed and tested.
- Do not expose any registration request list or sensitive application fields to non-managers.

### P1 — fix privacy and history defects
- Mask full student names in `get_quick_question_leaderboard_by_stage` or remove anonymous EXECUTE if public stage leaderboard is not intended.
- Retire hard-delete class and registration-request functions from the manager UI.
- Retire legacy capacity-based class functions for the six fixed-section design.
- Validate teacher dashboard caller/assignment scoping and finance test function isolation.

### P2 — harden callable surfaces
- Review all overload-specific grants and revoke default PUBLIC/anon/authenticated execution where no legitimate caller exists, after checking every Academy and Institute client call site.
- Add rate limiting and concurrency-safe duplicate handling to public quick-question submissions.
- Verify function return shapes and sensitive columns, fixed search_path, owner, and explicit authorization for every new function.

## Exact inventory

The 38 inspected signatures are listed below. Five have anonymous execution (marked `anon`); all have authenticated execution (`authenticated`).

- `admin_delete_quick_question(uuid)`
- `admin_delete_student(uuid)`
- `archive_academy_exam_and_delete(uuid)`
- `create_payment_request(uuid,text,text)`
- `get_academy_exam_questions(uuid)`
- `get_academy_exam_review(uuid)`
- `get_quick_question_leaderboard()` — anon
- `get_quick_question_leaderboard_by_stage(text)` — anon
- `get_quick_question_participant_count()`
- `get_quick_question_state(uuid,text)` — anon
- `grade_academy_exam_essay(uuid,numeric,text)`
- `institute_approve_student_application(uuid,text)`
- `institute_assign_student(uuid,uuid,jsonb)`
- `institute_confirm_registration_deposit_v1(uuid)`
- `institute_create_class_v2(text,text,text,text,text,integer)`
- `institute_delete_class_v2(uuid)`
- `institute_delete_registration_request_v1(uuid)`
- `institute_get_finance_test_dashboard_v1()`
- `institute_get_manager_dashboard_metrics_v2()`
- `institute_get_registration_deposit_v1()` — anon
- `institute_get_teacher_dashboard_v1()`
- `institute_link_accepted_registration_to_existing_student_v1(uuid)`
- `institute_list_manager_applications_v2(text,integer)`
- `institute_list_manager_classes_v2()`
- `institute_list_manager_teacher_accounts_v2()`
- `institute_list_registration_requests_v1(text,integer)`
- `institute_manager_set_registration_deposit_v1(integer)`
- `institute_reject_student_application(uuid,text)`
- `institute_review_registration_request_v1(uuid,text,text)`
- `institute_set_class_capacity_v2(uuid,integer)`
- `institute_set_class_status_v2(uuid,text)`
- `institute_set_teacher_account_active(uuid,boolean)`
- `institute_transfer_student(uuid,uuid,jsonb)`
- `is_admin()`
- `review_payment_request(uuid,text)`
- `save_academy_exam_draft(uuid,jsonb)`
- `start_academy_exam(uuid)`
- `submit_academy_exam(uuid,jsonb)`
- `submit_quick_question_answer(uuid,integer[],text)` — anon

## Execution record

Catalog-only SELECTs inspected `pg_proc`, function definitions, owner, function settings, ACL and effective EXECUTE privileges. No ACL changes, DDL, data writes, migrations, account changes or deployment occurred. Full runtime role tests remain outstanding.

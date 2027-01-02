# Institute UI RPC to SQL Contract Gap Inventory — 2027-01-03

Scope: exact static comparison of `institute.js` RPC call names against function declarations in every tracked SQL file under `supabase/` on `institute-structure-2027`. This is not a runtime availability test and does not establish whether functions exist in the live database.

## Result

- Unique RPC names called by `institute.js`: 35
- Function names found in tracked SQL files: 11
- UI RPC names with no matching SQL function declaration in the tracked Supabase tree: 34

## UI RPC names without tracked SQL definitions

- `institute_approve_student_application`
- `institute_confirm_registration_deposit_v1`
- `institute_create_employee_v2`
- `institute_create_payroll_period_v2`
- `institute_delete_registration_request_v1`
- `institute_generate_monthly_fee`
- `institute_get_finance_test_dashboard_v1`
- `institute_get_manager_dashboard_metrics_v2`
- `institute_get_manager_finance_dashboard_v2`
- `institute_get_registration_deposit_v1`
- `institute_link_accepted_registration_to_existing_student_v1`
- `institute_link_teacher_account`
- `institute_list_group_result_audit_v2`
- `institute_list_manager_applications_v2`
- `institute_list_manager_assessments_v2`
- `institute_list_manager_finance_options_v2`
- `institute_list_manager_group_results_v2`
- `institute_list_manager_guardian_links_v2`
- `institute_list_manager_monthly_finance_v2`
- `institute_list_manager_payroll_v2`
- `institute_list_manager_receipts_v2`
- `institute_list_manager_teacher_accounts_v2`
- `institute_list_registration_requests_v1`
- `institute_manager_set_registration_deposit_v1`
- `institute_pay_teacher`
- `institute_payroll_employee`
- `institute_post_expense`
- `institute_post_student_receipt`
- `institute_reject_student_application`
- `institute_review_guardian_link`
- `institute_review_registration_request_v1`
- `institute_revoke_guardian_link`
- `institute_set_teacher_account_active`
- `is_institute_admin`

These names are not automatically safe to implement as guessed stubs. Each requires inspection of its exact caller payload, expected return shape, role, data dependencies, and any existing live definition before a replacement contract is written.

## UI RPC names with tracked SQL definitions

- `institute_assign_student_subjects_v1`

## SQL files included in the scan

- `supabase/academy_files_storage.sql` — blob 8ef81e0beeca60880e85adb76ef2c87f7be70f59, 2130 characters
- `supabase/academy_materials_setup.sql` — blob 687dc435cd8e0a35a080124c8458a96be4d4fc41, 1415 characters
- `supabase/admin_delete_student.sql` — blob 102a83352d9a6f310bc012e5f3dea8e862d16391, 1569 characters
- `supabase/migrations/20261229000100_academy_push_subscriptions.sql` — blob fa324fae5b2dcd42c75a63685f06c93a11eea54b, 1827 characters
- `supabase/migrations/20261229000200_poll_results_admin_only.sql` — blob db05e173a17f4cf1d4d5a4680c56627ceb39d0a6, 2386 characters
- `supabase/migrations/20261229120000_academy_content_push_events.sql` — blob faa40e7680f5a605f7b84775bf7920e3673c7a43, 767 characters
- `supabase/migrations/20261229192504_enforce_single_active_device_for_enrolled_students.sql` — blob f1606afeb12001a7b84d33d6802571e284b200f2, 4148 characters
- `supabase/migrations/20270102000100_institute_fixed_sections.sql` — blob 177688a0ce2bac0e53db4b26fea0c07c854d4e2d, 6435 characters
- `supabase/quick_questions_setup.sql` — blob d08c43df8457069bf596c96593954aa44867ef26, 11832 characters
- `supabase/review/institute_actual_subject_receipts_v1_review.sql` — blob 3b6f09a19949f2ad77f4e1803d3813eb13fce2a9, 23527 characters

## Required integration sequence

1. Build a typed contract row for every UI call: caller page/action, exact arguments, expected result, role, transaction boundary, idempotency, and error handling.
2. Fetch and inspect any live definitions for names not in branch SQL before deciding whether to preserve, replace, or deprecate them.
3. Add canonical SQL/Edge Function implementation only after dependencies and authorization are established.
4. Change the UI and backend in the same branch change; do not leave half-migrated callers.
5. Verify every contract in a disposable Supabase environment with manager, teacher, student, guardian, unrelated authenticated, and anon contexts.

## Safety

No SQL was executed. No live function, ACL, policy, account, or data was changed. No merge or deployment was performed.

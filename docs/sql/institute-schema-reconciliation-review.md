# GEEL AL-MUSTAQBAL INSTITUTE — schema reconciliation review

Status: review-only engineering note. No production SQL was applied.

## Production schema verified on 2027-01-01

The live `public.institute_applications` table currently uses:
- `student_name`, `stage`, `gender`, `branch`, `subject_choices`
- `student_phone`, `home_address`, `guardian_name`, `guardian_phone`
- `status` values currently constrained to `pending`, `approved`, `rejected`
- `academic_year` defaults to `2026-2027`

The live `public.institute_teachers` table currently uses `full_name`, `subject`, `is_active`.
The live `public.institute_teacher_accounts` table maps `teacher_id` to `user_id`.
The live `public.institute_admins` table identifies institute managers by `user_id`.

## Blocking mismatches found in review SQL

1. `institute-registration-review.sql` proposes application columns `full_name`, `track`, `academic_branch`, and `requested_subjects`, which do not match the live application table.
2. The same file proposes membership and student-subject table definitions with assumptions that are not yet present in production.
3. `institute-academic-organization-review.sql` references `institute_applications.stage`, `gender`, and `subject_choices` in its RPCs, which matches the live application schema, but its membership definition conflicts with the broader membership model in the registration review file: its membership_type only allows student, while the other design needs student, teacher, guardian, and employee.
4. The academic organization SQL assumes `institute_teachers` has an `id`, `subject`, and `is_active`; these fields do exist in production. Teacher account identity is separately stored in `institute_teacher_accounts` and must be joined deliberately.
5. The guardian-link SQL depends on a single canonical membership model and must not be applied until that model is settled. Its manager-only write and verified-link read design remains a proposal, not a tested production control.

## Canonical direction for the next revision

- Preserve the existing production application table and its column names. Do not rename or replace existing columns.
- Build one canonical `institute_memberships` table that supports student, teacher, guardian, and employee membership types, while preserving the existing `institute_admins` manager source.
- Link student memberships to approved student applications. Link teacher memberships to the existing teacher/account mapping with explicit uniqueness and lifecycle rules; do not duplicate teacher identity records.
- Use the existing application values `stage`, `gender`, `branch`, and `subject_choices` for class/subject compatibility validation.
- Reconcile the subject allocation model before writing RPCs: choose one teacher reference model and use it consistently. Prefer a foreign key to `institute_teachers.id`, with teacher login identity resolved through `institute_teacher_accounts`.
- Guardian membership must be separately approved and linked by a manager to an approved student membership. Guardian reads must be limited to verified links only.
- Add explicit RLS policies and pgTAP tests for anonymous, unrelated user, student, teacher, guardian, and manager roles.
- Finance, receipts, attendance, and grades remain separate modules and must not be inferred from the current registration tables.

## Release safety

This document is not a migration. Do not run the review SQL on production. Do not deploy the Institute UI or expose student/guardian records until schema reconciliation, policy tests, and a reviewed production migration plan are complete and explicitly approved.

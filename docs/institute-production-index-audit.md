# Production Institute constraint and index check
Date: 2027-01-01
Scope: read-only metadata inspection of production Supabase project. No rows or schema changed.

## Confirmed production indexes

- `institute_admins`: primary key on `user_id`.
- `institute_applications`: primary key on `id`; index on `(status, created_at desc)`; partial unique index `institute_one_open_application_per_user_year` on `(user_id, academic_year)` where status is pending.
- `institute_teachers`: primary key on `id`; unique index on `(full_name, subject)`; lookup index on `(subject, is_active, full_name)`.
- `institute_teacher_accounts`: primary key on `id`; unique index on `teacher_id`; partial index on `user_id` where `is_active`.

## Design consequences

1. Do not add another pending-application uniqueness index under a different name; the production index already enforces one pending application per user/year.
2. Do not blindly apply the teacher-account review SQL. Production already has `institute_teacher_accounts`, and its unique `teacher_id` index is stricter than the proposed partial unique active-teacher index. Inspect the exact table columns, constraints, and existing mappings before proposing any change.
3. The production `institute_teacher_accounts` user lookup index is not unique even for active rows. The canonical model must explicitly decide whether one user may map to multiple teacher records. Current intended behavior is one active teacher identity per login, but enforce only after checking existing rows and resolving duplicates.
4. Teacher records are already unique by name+subject. This is not a safe substitute for teacher account identity; continue to use the explicit account mapping.
5. Keep the existing pending application uniqueness behavior and preserve all existing application rows.

## Remaining inspection before migration authoring

- Retrieve the full production column definitions and constraints for all four Institute tables, including check constraints and foreign keys.
- Retrieve the RLS policies separately and inspect manager helper function definition and grants.
- Check current counts and mapping anomalies without exposing personal values.
- Only after these checks, draft one additive migration for the canonical membership model and a pgTAP test suite.

## Safety

This is an observation record, not executable SQL. No production migration or deployment was performed.

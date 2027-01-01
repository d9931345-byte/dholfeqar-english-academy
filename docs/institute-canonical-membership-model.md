# Canonical Institute Membership Model
Date: 2027-01-01
Status: design decision / review-only. This is not a production migration.

## Decision

The Institute must have exactly one canonical `public.institute_memberships` model. The previous review files disagree: the academic organization file permits only `student`, while the registration review expects `student`, `teacher`, `guardian`, and `employee`. Do not apply either file as-is.

## Canonical logical contract

One row represents one user's membership in the Institute for one academic year and one membership type.

Required attributes:
- `id`: UUID primary key.
- `user_id`: FK to `auth.users(id)`.
- `academic_year`: required year label.
- `membership_type`: exactly one of `student`, `teacher`, `guardian`, `employee`.
- `status`: `pending`, `approved`, `suspended`, or `archived`.
- `approved_by`, `approved_at`: populated only for approved memberships and tied to a manager action.
- `created_at`, `updated_at`.

Source-specific links:
- Student membership: exactly one approved `institute_applications.id`; unique application link.
- Teacher membership: linked to the existing `institute_teachers.id` through the manager-maintained `institute_teacher_accounts` mapping. Do not create a second teacher identity record.
- Guardian membership: no student application FK; children are linked separately through manager-verified `institute_guardian_links`.
- Employee membership: no student application FK; manager-created and audited.

Integrity:
- Unique `(user_id, academic_year, membership_type)`.
- Student rows require `application_id`; non-student rows must not point at a student application.
- A teacher's active account mapping must resolve to exactly one approved teacher membership for the same academic year.
- Guardian links require approved guardian and student memberships in the same academic year, different users, and manager verification.
- Membership suspension or archive must immediately remove access through every dependent RLS policy.

## Production compatibility

Keep the live application table and its existing field names unchanged:
`student_name`, `stage`, `gender`, `branch`, `subject_choices`, `student_phone`, `home_address`, `guardian_name`, `guardian_phone`, `status`, `academic_year`.

The approval workflow must read these exact fields. Do not introduce a parallel `full_name` / `track` / `requested_subjects` application schema. Do not rename or drop production columns.

## Required implementation sequence

1. Inspect exact production constraints, indexes, triggers, RLS policies, and existing rows for the current application and teacher tables.
2. Produce a migration that creates the canonical membership table once, with additive constraints and indexes only.
3. Add an idempotent manager approval RPC: lock application, require `status='pending'`, update status and reviewer metadata, create one student membership atomically, and return the existing membership on safe retry.
4. Add teacher membership reconciliation against `institute_teachers` and `institute_teacher_accounts`; never allow teachers to self-claim mappings.
5. Add guardian and employee membership manager workflows.
6. Add class and subject allocation using existing stage/gender/subject choice values; enforce class capacity under row lock and retain transfer history.
7. Add narrow RLS read paths and pgTAP tests before connecting dashboards.
8. Review the complete migration and test results, then request explicit production approval before applying.

## Dashboard data boundaries

- Student: own approved membership, own assigned subjects/class, own attendance/grades, own financial ledger and receipts.
- Teacher: own teacher identity, own current assignments, minimal student roster fields only. Never expose guardian phones, home addresses, or the full application row.
- Guardian: only children connected through verified links; no pending or revoked link data.
- Manager: full Institute scope, with sensitive reads and financial mutations audited.

## Known defects to correct before use

- `institute-academic-organization-review.sql` currently restricts membership_type to student only.
- `institute-registration-review.sql` declares a conflicting four-type model and a different student-subject relationship shape.
- `institute-approval-workflow-review.sql` depends on the student-only membership definition.
- `institute-guardian-links-review.sql` assumes the canonical membership model exists but does not itself establish it.
- `institute-teacher-identity-roster-review.sql` creates a teacher account mapping already present in production according to the current schema inventory; reconcile rather than blindly recreate it.
- `institute-student.html` depends on membership and finance views not yet confirmed in production.
- Guardian page is explicitly a static placeholder; teacher dashboard modules other than the limited roster section are not fully wired.

## Release gate

No SQL in this document was executed. No production database, live student data, main branch, or deployment was changed. Feature branch files are development artifacts only.


## Reconciled SQL review artifact — 2027-01-01

The exact four-type table definition is now captured in
`docs/sql/institute-canonical-membership-table-review.sql`. It is a
transactional review script ending in ROLLBACK; it creates no persistent
objects. It defines the source-link rules, approval metadata, unique
application link, one teacher membership per academic year, and own-or-manager
SELECT only. It intentionally grants no direct client write access.

This is the replacement target for the student-only table definition at the
top of `docs/sql/institute-academic-organization-review.sql`. That older file
must not be run as-is. The existing student approval RPC is compatible with
the proposed column names, but it is still dependent on the canonical table
and has not been run or tested.

The production `institute_teacher_accounts` table remains the identity
mapping source. A teacher membership must be created only by a manager RPC
that verifies the mapping's teacher_id, user_id, active state, and active
teacher record. The unique teacher/year index in the canonical proposal does
not replace the mapping-table uniqueness checks.

## Remaining design gate

Before a single consolidated migration is prepared, resolve teacher mapping
deactivation/relink behavior. Production has a unique constraint on
`institute_teacher_accounts.teacher_id` across all rows, so simply inserting
a second mapping row for a previously linked teacher will fail. The manager
workflow must either reactivate/update the existing mapping with a complete
audit trail, or use a separately approved history model. No automatic choice
has been made here.

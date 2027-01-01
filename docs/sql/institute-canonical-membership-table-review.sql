-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Canonical Institute membership table, reconciled to the live application
-- and teacher identity tables. This transaction deliberately rolls back.
--
-- Replaces the incompatible student-only membership definition in
-- institute-academic-organization-review.sql and the temporary
-- institute_memberships_proposed table in the earlier proposal.
-- Does not modify application, teacher, teacher-account, profile, or Academy tables.

begin;

create table public.institute_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  academic_year text not null
    check (char_length(btrim(academic_year)) between 4 and 20),
  membership_type text not null
    check (membership_type in ('student','teacher','guardian','employee')),
  status text not null default 'pending'
    check (status in ('pending','approved','suspended','archived')),
  application_id uuid references public.institute_applications(id) on delete restrict,
  teacher_id uuid references public.institute_teachers(id) on delete restrict,
  approved_by uuid references auth.users(id) on delete restrict,
  approved_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),

  constraint institute_membership_source_by_type check (
    (membership_type = 'student' and application_id is not null and teacher_id is null)
    or (membership_type = 'teacher' and application_id is null and teacher_id is not null)
    or (membership_type in ('guardian','employee') and application_id is null and teacher_id is null)
  ),
  constraint institute_membership_approval_metadata check (
    (status = 'approved' and approved_by is not null and approved_at is not null)
    or (status <> 'approved' and approved_by is null and approved_at is null)
  ),
  constraint institute_membership_user_year_type_unique
    unique (user_id, academic_year, membership_type)
);

create unique index institute_membership_application_unique
  on public.institute_memberships(application_id)
  where application_id is not null;

create unique index institute_membership_teacher_year_unique
  on public.institute_memberships(teacher_id, academic_year)
  where teacher_id is not null;

create index institute_memberships_user_status_year_idx
  on public.institute_memberships(user_id, status, academic_year);

alter table public.institute_memberships enable row level security;
revoke all on public.institute_memberships from public, anon, authenticated;
grant select on public.institute_memberships to authenticated;

create policy institute_memberships_read_own_or_manager
  on public.institute_memberships
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.is_institute_admin())
  );

-- No direct client INSERT/UPDATE/DELETE. State changes use narrow
-- manager-only RPCs. Cross-table invariants are enforced by those RPCs:
-- 1. Student application.user_id and academic_year match this row exactly.
-- 2. Application is approved before student membership becomes approved.
-- 3. teacher_id resolves to an active teacher and exactly one active
--    institute_teacher_accounts row whose user_id matches this row.
-- 4. Teacher membership cannot be approved while its mapping is inactive.
-- 5. Guardian links require approved guardian/student memberships in same year.
--
-- Compatibility note: production institute_teacher_accounts already has
-- UNIQUE(teacher_id) across all rows. Do not create a duplicate mapping table.
-- Teacher mapping deactivation/relink semantics still require a deliberate
-- policy because a second mapping row for the same teacher_id is prevented.
--
-- Before production:
-- * remove the student-only membership CREATE TABLE from the academic draft;
-- * align the student approval RPC to these exact columns;
-- * add manager-only teacher/guardian/employee membership RPCs;
-- * run isolated pgTAP tests for identity, status, concurrency, and RLS.

rollback;

-- This file creates no persistent objects; it is a schema review artifact.

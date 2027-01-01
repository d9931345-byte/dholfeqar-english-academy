-- REVIEW-ONLY CANONICAL MEMBERSHIP PROPOSAL
-- DO NOT APPLY TO PRODUCTION.
-- Uses existing production institute_applications, institute_teachers,
-- and institute_teacher_accounts tables. Does not modify/recreate them.

begin;

create table public.institute_memberships_proposed (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  academic_year text not null,
  membership_type text not null
    check (membership_type in ('student','teacher','guardian','employee')),
  status text not null default 'pending'
    check (status in ('pending','approved','suspended','archived')),
  application_id uuid references public.institute_applications(id) on delete restrict,
  teacher_id uuid references public.institute_teachers(id) on delete restrict,
  approved_by uuid references auth.users(id) on delete restrict,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint institute_membership_type_source_check check (
    (membership_type = 'student' and application_id is not null and teacher_id is null)
    or (membership_type = 'teacher' and application_id is null and teacher_id is not null)
    or (membership_type in ('guardian','employee') and application_id is null and teacher_id is null)
  ),
  constraint institute_membership_approval_state_check check (
    (status = 'approved' and approved_by is not null and approved_at is not null)
    or (status <> 'approved' and approved_by is null and approved_at is null)
  ),
  constraint institute_membership_user_year_type_unique
    unique (user_id, academic_year, membership_type)
);

create unique index institute_membership_application_unique
  on public.institute_memberships_proposed(application_id)
  where application_id is not null;

create unique index institute_membership_teacher_year_unique
  on public.institute_memberships_proposed(teacher_id, academic_year)
  where teacher_id is not null;

create index institute_memberships_user_status_idx
  on public.institute_memberships_proposed(user_id, status, academic_year);

alter table public.institute_memberships_proposed enable row level security;
revoke all on public.institute_memberships_proposed from public, anon, authenticated;
grant select on public.institute_memberships_proposed to authenticated;

create policy institute_memberships_proposed_read_own_or_manager
on public.institute_memberships_proposed
for select to authenticated
using (
  user_id = (select auth.uid())
  or (select public.is_institute_admin())
);

-- Cross-table invariants cannot be expressed by CHECK constraints:
-- * student application_id must resolve to the same user_id and academic_year;
-- * teacher_id must resolve through exactly one active
--   institute_teacher_accounts row whose user_id equals membership.user_id.
-- Enforce these in manager-only SECURITY DEFINER RPCs (fixed search_path,
-- auth.uid()-derived manager check), and cover mismatches/ambiguous mappings
-- in pgTAP. Do not grant clients direct INSERT/UPDATE/DELETE.
--
-- Teacher reconciliation must reject:
-- * missing/inactive account mapping;
-- * mapping.user_id different from requested membership.user_id;
-- * more than one active teacher_id mapped to the same user_id;
-- * inactive teacher record.
--
-- Before replacing this proposed table with canonical public.institute_memberships:
-- 1. inspect live table names/constraints/indexes again to prevent collisions;
-- 2. verify application user/year and teacher-account identity in RPCs;
-- 3. ensure manager-only state changes and audit metadata;
-- 4. ensure dashboard reads require approved memberships;
-- 5. run the isolated pgTAP suite, including concurrent approval and retry tests.

rollback;

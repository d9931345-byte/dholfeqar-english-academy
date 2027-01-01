-- REVIEW-ONLY CANONICAL MEMBERSHIP PROPOSAL
-- DO NOT APPLY TO PRODUCTION.
-- Requires a separate reviewed approval RPC and pgTAP suite.
-- Uses existing production institute_applications and institute_teachers tables.
-- Does not recreate or modify either existing table.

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
    or (status <> 'approved')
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

-- No client INSERT/UPDATE/DELETE grants or policies are included.
-- A reviewed manager-only RPC must create/approve/suspend/archive memberships.
-- Before replacing the proposed table name with the canonical production name:
-- 1. verify app_id/user_id/academic_year match the approved application;
-- 2. verify teacher_id is active and maps to the same user_id through the
--    existing institute_teacher_accounts row;
-- 3. ensure only manager can approve/suspend/archive;
-- 4. ensure status changes are audited;
-- 5. ensure student/teacher dashboard reads require status='approved';
-- 6. test retry/concurrency and all negative RLS cases.

rollback;

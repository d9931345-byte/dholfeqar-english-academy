-- REVIEW-ONLY SQL DESIGN for Geel Al-Mustaqbal Institute.
-- DO NOT RUN ON PRODUCTION.
-- This is a review artifact, not a Supabase migration.
-- Assumptions:
--   * Existing academy tables and profiles remain untouched.
--   * Supabase Auth is shared only for authentication (auth.users.id).
--   * Institute admin authorization is provisioned server-side in app_metadata:
--       { "institute_role": "admin" }
--     Never trust user_metadata for authorization.
--   * academic_year is explicitly selected by institute management.
--   * Paid lesson access is granted per student-subject after verified receipt.
--   * Storage bucket and lesson source tables must be inspected before Storage RLS is authored.

begin;

create schema if not exists institute_private;
revoke all on schema institute_private from public, anon, authenticated;

-- Helper reads trusted app_metadata only. No SECURITY DEFINER.
create or replace function public.is_institute_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'institute_role') = 'admin', false);
$$;

revoke all on function public.is_institute_admin() from public;
grant execute on function public.is_institute_admin() to authenticated;

create table if not exists public.institute_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  academic_year text not null check (length(trim(academic_year)) between 4 and 20),
  track text not null check (track in ('sixth_boys','sixth_girls','third_boys','third_girls')),
  full_name text not null check (length(trim(full_name)) >= 5),
  school_name text not null,
  academic_branch text,
  student_phone text not null,
  home_address text not null,
  guardian_name text not null,
  guardian_phone text not null,
  requested_subjects jsonb not null default '[]'::jsonb
    check (jsonb_typeof(requested_subjects) = 'array'),
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','withdrawn')),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (track like 'sixth_%' and academic_branch in ('scientific','literary'))
    or (track like 'third_%' and academic_branch is null)
  ),
  check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (status <> 'pending')
  )
);

-- A user may submit again after a rejected/withdrawn application, but cannot
-- have two simultaneously pending applications for the same academic year.
create unique index if not exists institute_one_pending_application_per_year
  on public.institute_applications(user_id, academic_year)
  where status = 'pending';

create index if not exists institute_applications_status_year_idx
  on public.institute_applications(status, academic_year, submitted_at desc);

create table if not exists public.institute_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  application_id uuid not null unique references public.institute_applications(id) on delete restrict,
  academic_year text not null,
  membership_type text not null check (membership_type in ('student','teacher','guardian','employee')),
  status text not null default 'approved'
    check (status in ('approved','suspended','archived')),
  approved_by uuid not null references auth.users(id),
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, academic_year, membership_type)
);

create table if not exists public.institute_student_subjects (
  id uuid primary key default gen_random_uuid(),
  student_membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  subject_id uuid not null,
  teacher_membership_id uuid references public.institute_memberships(id) on delete restrict,
  starts_on date not null default current_date,
  ends_on date,
  status text not null default 'active' check (status in ('active','paused','ended')),
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);

create index if not exists institute_student_subjects_student_idx
  on public.institute_student_subjects(student_membership_id, status);

create table if not exists public.institute_student_content_entitlements (
  id uuid primary key default gen_random_uuid(),
  student_subject_id uuid not null references public.institute_student_subjects(id) on delete restrict,
  status text not null default 'locked'
    check (status in ('locked','active','expired','suspended','waived')),
  valid_from timestamptz,
  valid_until timestamptz,
  receipt_reference text,
  approved_by uuid references auth.users(id),
  approval_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_until is null or valid_from is null or valid_until > valid_from),
  check (
    (status in ('active','waived') and valid_from is not null and approved_by is not null)
    or status not in ('active','waived')
  )
);

create index if not exists institute_entitlements_subject_status_idx
  on public.institute_student_content_entitlements(student_subject_id, status, valid_until);

-- RLS is enabled on every exposed table.
alter table public.institute_applications enable row level security;
alter table public.institute_memberships enable row level security;
alter table public.institute_student_subjects enable row level security;
alter table public.institute_student_content_entitlements enable row level security;

-- Explicit Data API grants. RLS remains the row-level authorization boundary.
grant select, insert, update on public.institute_applications to authenticated;
grant select on public.institute_memberships to authenticated;
grant select on public.institute_student_subjects to authenticated;
grant select on public.institute_student_content_entitlements to authenticated;

-- Applicants can create and read only their own applications.
create policy institute_applications_insert_own
on public.institute_applications
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'pending'
  and reviewed_by is null
  and reviewed_at is null
);

create policy institute_applications_select_own_or_admin
on public.institute_applications
for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_institute_admin()));

-- Only trusted institute admins may review/change an application.
create policy institute_applications_update_admin
on public.institute_applications
for update to authenticated
using ((select public.is_institute_admin()))
with check ((select public.is_institute_admin()));

create policy institute_memberships_select_own_or_admin
on public.institute_memberships
for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_institute_admin()));

create policy institute_student_subjects_select_own_or_admin
on public.institute_student_subjects
for select to authenticated
using (
  (select public.is_institute_admin())
  or exists (
    select 1
    from public.institute_memberships m
    where m.id = institute_student_subjects.student_membership_id
      and m.user_id = (select auth.uid())
      and m.membership_type = 'student'
      and m.status = 'approved'
  )
);

create policy institute_entitlements_select_own_or_admin
on public.institute_student_content_entitlements
for select to authenticated
using (
  (select public.is_institute_admin())
  or exists (
    select 1
    from public.institute_student_subjects ss
    join public.institute_memberships m on m.id = ss.student_membership_id
    where ss.id = institute_student_content_entitlements.student_subject_id
      and m.user_id = (select auth.uid())
      and m.membership_type = 'student'
      and m.status = 'approved'
  )
);

-- No client INSERT/UPDATE/DELETE policies exist for memberships, subject links,
-- or entitlements. Those writes must be performed by a trusted server-side
-- workflow after admin authorization and verified payment. Never expose the
-- service_role key in the browser.

-- IMPORTANT follow-up work before implementation:
-- 1. Inspect current academy lesson tables and Storage bucket usage.
-- 2. Keep institute lesson records separate from academy courses/enrollments.
-- 3. Put institute lesson files in a PRIVATE bucket, not a public bucket.
-- 4. Add storage.objects SELECT policy only after the exact bucket_id and
--    object-path-to-institute-subject mapping are known and tested.
-- 5. Create entitlements only after a receipt is recorded and verified.
-- 6. Implement admin approval + membership creation as one trusted,
--    auditable transaction; do not let applicants set status or membership.
-- 7. Add immutable audit/receipt allocation records before finance integration.
-- 8. Test anonymous, academy-only, institute-applicant, approved unpaid,
--    approved paid-for-one-subject, teacher, guardian, and admin scenarios.
-- 9. Newly created public tables may not be exposed automatically by the
--    Data API; review project Data API settings and explicit GRANTs.

rollback;

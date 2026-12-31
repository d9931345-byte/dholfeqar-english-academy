-- REVIEW-ONLY SQL DESIGN for institute applications and memberships.
-- DO NOT RUN ON PRODUCTION.
-- Institute teaching is in-person; no paid online lesson entitlement is designed.
-- Existing academy tables and profiles remain untouched.
-- Authentication uses the platform's existing auth.users identity.
-- Institute administrator authorization uses public.institute_admins and
-- public.is_institute_admin(); it does not use profiles.role or app_metadata.

begin;

create schema if not exists institute_private;
revoke all on schema institute_private from public, anon, authenticated;

-- Documentation-aligned helper. The production table was provisioned separately.
create or replace function public.is_institute_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.institute_admins ia
    where ia.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_institute_admin() from public, anon;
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
  requested_subjects jsonb not null default '[]'::jsonb check (jsonb_typeof(requested_subjects) = 'array'),
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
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
  check ((status = 'pending' and reviewed_by is null and reviewed_at is null) or status <> 'pending')
);

create unique index if not exists institute_one_pending_application_per_year
  on public.institute_applications(user_id, academic_year) where status = 'pending';
create index if not exists institute_applications_status_year_idx
  on public.institute_applications(status, academic_year, submitted_at desc);

create table if not exists public.institute_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  application_id uuid not null unique references public.institute_applications(id) on delete restrict,
  academic_year text not null,
  membership_type text not null check (membership_type in ('student','teacher','guardian','employee')),
  status text not null default 'approved' check (status in ('approved','suspended','archived')),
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

alter table public.institute_applications enable row level security;
alter table public.institute_memberships enable row level security;
alter table public.institute_student_subjects enable row level security;

grant select, insert, update on public.institute_applications to authenticated;
grant select on public.institute_memberships, public.institute_student_subjects to authenticated;

create policy institute_applications_insert_own on public.institute_applications
for insert to authenticated with check (
  user_id = (select auth.uid()) and status = 'pending'
  and reviewed_by is null and reviewed_at is null
);
create policy institute_applications_select_own_or_admin on public.institute_applications
for select to authenticated using (
  user_id = (select auth.uid()) or (select public.is_institute_admin())
);
create policy institute_applications_update_admin on public.institute_applications
for update to authenticated using ((select public.is_institute_admin()))
with check ((select public.is_institute_admin()));
create policy institute_memberships_select_own_or_admin on public.institute_memberships
for select to authenticated using (
  user_id = (select auth.uid()) or (select public.is_institute_admin())
);
create policy institute_student_subjects_select_own_or_admin on public.institute_student_subjects
for select to authenticated using (
  (select public.is_institute_admin()) or exists (
    select 1 from public.institute_memberships m
    where m.id = institute_student_subjects.student_membership_id
      and m.user_id = (select auth.uid())
      and m.membership_type = 'student' and m.status = 'approved'
  )
);

-- Membership and subject-link writes must be performed by trusted server-side
-- workflows after approval. Never expose the service_role key in the browser.
-- Before implementation: add audited approval, subject catalog, teacher links,
-- immutable finance records and test anonymous/applicant/student/teacher/
-- guardian/admin access. Keep academy content and permissions unchanged.
-- Free YouTube review resources, if added later, must be separate; unlisted
-- links can be reshared and do not provide exclusive technical protection.

rollback;

-- GEEL AL-MUSTAQBAL INSTITUTE: independent student applications
-- Review and apply only after approval. Does not touch academy tables or profiles.role.

create table if not exists public.institute_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  academic_year text not null default '2026-2027',
  student_name text not null check (char_length(btrim(student_name)) >= 5),
  school_name text not null check (char_length(btrim(school_name)) >= 2),
  stage text not null check (stage in ('sixth_preparatory','third_intermediate')),
  gender text not null check (gender in ('boys','girls')),
  branch text null check (branch is null or branch in ('scientific','literary')),
  student_phone text not null check (student_phone ~ '^07[0-9]{9}$'),
  home_address text not null check (char_length(btrim(home_address)) >= 8),
  guardian_name text not null check (char_length(btrim(guardian_name)) >= 3),
  guardian_phone text not null check (guardian_phone ~ '^07[0-9]{9}$'),
  subject_choices jsonb not null check (
    jsonb_typeof(subject_choices) = 'array'
    and jsonb_array_length(subject_choices) between 1 and 10
  ),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  manager_note text null,
  reviewed_by uuid null references auth.users(id) on delete set null,
  reviewed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint institute_sixth_branch_required check (
    stage <> 'sixth_preparatory' or branch is not null
  ),
  constraint institute_non_sixth_branch_null check (
    stage = 'sixth_preparatory' or branch is null
  )
);

create unique index if not exists institute_one_open_application_per_user_year
on public.institute_applications(user_id, academic_year)
where status = 'pending';

create index if not exists institute_applications_status_created_idx
on public.institute_applications(status, created_at desc);

alter table public.institute_applications enable row level security;

revoke all on public.institute_applications from anon, authenticated;
grant select, insert on public.institute_applications to authenticated;
grant update (status, manager_note, reviewed_by, reviewed_at, updated_at)
on public.institute_applications to authenticated;

drop policy if exists institute_applications_select_own_or_manager on public.institute_applications;
create policy institute_applications_select_own_or_manager
on public.institute_applications for select to authenticated
using ((select auth.uid()) = user_id or (select public.is_institute_admin()));

drop policy if exists institute_applications_insert_own_pending on public.institute_applications;
create policy institute_applications_insert_own_pending
on public.institute_applications for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and status = 'pending'
  and reviewed_by is null
  and reviewed_at is null
  and manager_note is null
);

drop policy if exists institute_applications_update_manager_only on public.institute_applications;
create policy institute_applications_update_manager_only
on public.institute_applications for update to authenticated
using ((select public.is_institute_admin()))
with check (
  (select public.is_institute_admin())
  and status in ('pending','approved','rejected')
  and (status = 'pending' or (reviewed_by = (select auth.uid()) and reviewed_at is not null))
);

-- No DELETE policy: submitted applications are retained for auditability.

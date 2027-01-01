-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Independent guest teacher applications and Auth identities.
-- This migration is intentionally separate from the academy student registration flow.

begin;

create table if not exists public.institute_teacher_applications (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 3 and 120),
  phone text not null check (phone ~ '^07[0-9]{9}$'),
  subjects text[] not null check (cardinality(subjects) between 1 and 7),
  stages text[] not null check (cardinality(stages) between 1 and 2),
  experience_years integer not null default 0 check (experience_years between 0 and 60),
  note text check (note is null or char_length(note) <= 1000),
  status text not null default 'pending'
    check (status in ('pending','provisioning','approved','rejected')),
  manager_note text,
  reviewed_by uuid references auth.users(id) on delete restrict,
  reviewed_at timestamptz,
  teacher_id uuid references public.institute_teachers(id) on delete restrict,
  auth_user_id uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists institute_teacher_applications_status_created_idx
  on public.institute_teacher_applications(status, created_at desc);

create table if not exists public.institute_teacher_accounts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id)
);

alter table public.institute_teacher_accounts
  add column if not exists username text;

drop index if exists public.institute_teacher_accounts_one_active_user;
create unique index if not exists institute_teacher_accounts_one_active_teacher
  on public.institute_teacher_accounts(teacher_id) where is_active;

create table if not exists public.institute_teacher_logins (
  user_id uuid primary key references auth.users(id) on delete restrict,
  username text not null unique
    check (username = lower(username) and username ~ '^[a-z0-9_]{4,24}

alter table public.institute_teacher_applications enable row level security;
alter table public.institute_teacher_accounts enable row level security;

revoke all on public.institute_teacher_applications from public, anon, authenticated;
revoke all on public.institute_teacher_accounts from public, anon, authenticated;
grant select on public.institute_teacher_accounts to authenticated;

drop policy if exists institute_teacher_accounts_manager_read on public.institute_teacher_accounts;
create policy institute_teacher_accounts_manager_read
  on public.institute_teacher_accounts for select to authenticated
  using ((select public.is_institute_admin()));

drop policy if exists institute_teacher_accounts_read_own on public.institute_teacher_accounts;
create policy institute_teacher_accounts_read_own
  on public.institute_teacher_accounts for select to authenticated
  using (user_id = (select auth.uid()) and is_active);

-- The trusted Edge Function is the only writer for all three tables (service_role).
-- The manager identity is verified server-side against institute_admins.
-- No anon INSERT policy is granted: public submissions pass through validation
-- and rate limiting in the Edge Function.

-- Important: the current on_auth_user_created trigger calls handle_new_student
-- and unconditionally inserts a student profile. Teacher Auth identities must
-- be explicitly exempted using server-controlled app_metadata.account_type.
-- This preserves the existing student validation path unchanged.
create or replace function public.handle_new_student()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_grade text;
  v_full_name text;
  v_phone text;
  v_phone_digits text;
  v_city text;
  v_school text;
  v_name_parts integer;
begin
  if new.raw_app_meta_data ->> 'account_type' = 'institute_teacher' then
    return new;
  end if;

  v_grade := nullif(btrim(new.raw_user_meta_data ->> 'grade_level'), '');
  v_full_name := nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_phone := nullif(btrim(new.raw_user_meta_data ->> 'phone'), '');
  v_city := nullif(btrim(new.raw_user_meta_data ->> 'city'), '');
  v_school := nullif(btrim(new.raw_user_meta_data ->> 'school_name'), '');
  v_phone_digits := regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g');
  v_name_parts := case when v_full_name is null then 0
    else cardinality(regexp_split_to_array(btrim(v_full_name), '[[:space:]]+')) end;

  if v_full_name is null or v_name_parts < 4 then
    raise exception 'يجب إدخال أربعة أسماء على الأقل';
  end if;
  if length(v_phone_digits) <> 11 then
    raise exception 'رقم الهاتف يجب أن يتكون من 11 رقماً بالضبط';
  end if;
  if v_city is null then raise exception 'يرجى إدخال المدينة'; end if;
  if v_school is null then raise exception 'يرجى إدخال اسم المدرسة'; end if;
  if v_grade is null or v_grade not in ('السادس الإعدادي','الخامس الإعدادي','الثالث المتوسط') then
    raise exception 'يرجى اختيار الصف أو المرحلة الدراسية';
  end if;

  insert into public.profiles (
    id, full_name, phone, city, school_name, grade_level, role, approval_status
  ) values (
    new.id, v_full_name, v_phone_digits, v_city, v_school, v_grade, 'student', 'approved'
  );

  return new;
end;
$function$;

-- Keep the trigger function private; Supabase Auth invokes it as part of user creation.
revoke all on function public.handle_new_student() from public, anon, authenticated;

commit;

-- Required pre-production verification:
-- 1) Normal academy student registration still inserts an approved student profile.
-- 2) A server-created Auth user with app_metadata.account_type='institute_teacher'
--    creates no profiles row and cannot pass academy student role checks.
-- 3) An ordinary client cannot INSERT/SELECT teacher applications or mutate teacher accounts.
-- 4) Only the manager Edge Function can approve/reject/provision.
-- 5) Teacher login resolves username through institute_teacher_accounts, never profiles.
-- 6) Teacher A cannot read Teacher B's roster; no access to academy exam RPCs or student data.
),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
alter table public.institute_teacher_logins enable row level security;
revoke all on public.institute_teacher_logins from public, anon, authenticated;

alter table public.institute_teacher_applications enable row level security;
alter table public.institute_teacher_accounts enable row level security;

revoke all on public.institute_teacher_applications from public, anon, authenticated;
revoke all on public.institute_teacher_accounts from public, anon, authenticated;
grant select on public.institute_teacher_accounts to authenticated;

drop policy if exists institute_teacher_accounts_manager_read on public.institute_teacher_accounts;
create policy institute_teacher_accounts_manager_read
  on public.institute_teacher_accounts for select to authenticated
  using ((select public.is_institute_admin()));

drop policy if exists institute_teacher_accounts_read_own on public.institute_teacher_accounts;
create policy institute_teacher_accounts_read_own
  on public.institute_teacher_accounts for select to authenticated
  using (user_id = (select auth.uid()) and is_active);

-- The trusted Edge Function is the only writer for both tables (service_role).
-- The manager identity is verified server-side against institute_admins.
-- No anon INSERT policy is granted: public submissions pass through validation
-- and rate limiting in the Edge Function.

-- Important: the current on_auth_user_created trigger calls handle_new_student
-- and unconditionally inserts a student profile. Teacher Auth identities must
-- be explicitly exempted using server-controlled app_metadata.account_type.
-- This preserves the existing student validation path unchanged.
create or replace function public.handle_new_student()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_grade text;
  v_full_name text;
  v_phone text;
  v_phone_digits text;
  v_city text;
  v_school text;
  v_name_parts integer;
begin
  if new.raw_app_meta_data ->> 'account_type' = 'institute_teacher' then
    return new;
  end if;

  v_grade := nullif(btrim(new.raw_user_meta_data ->> 'grade_level'), '');
  v_full_name := nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_phone := nullif(btrim(new.raw_user_meta_data ->> 'phone'), '');
  v_city := nullif(btrim(new.raw_user_meta_data ->> 'city'), '');
  v_school := nullif(btrim(new.raw_user_meta_data ->> 'school_name'), '');
  v_phone_digits := regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g');
  v_name_parts := case when v_full_name is null then 0
    else cardinality(regexp_split_to_array(btrim(v_full_name), '[[:space:]]+')) end;

  if v_full_name is null or v_name_parts < 4 then
    raise exception 'يجب إدخال أربعة أسماء على الأقل';
  end if;
  if length(v_phone_digits) <> 11 then
    raise exception 'رقم الهاتف يجب أن يتكون من 11 رقماً بالضبط';
  end if;
  if v_city is null then raise exception 'يرجى إدخال المدينة'; end if;
  if v_school is null then raise exception 'يرجى إدخال اسم المدرسة'; end if;
  if v_grade is null or v_grade not in ('السادس الإعدادي','الخامس الإعدادي','الثالث المتوسط') then
    raise exception 'يرجى اختيار الصف أو المرحلة الدراسية';
  end if;

  insert into public.profiles (
    id, full_name, phone, city, school_name, grade_level, role, approval_status
  ) values (
    new.id, v_full_name, v_phone_digits, v_city, v_school, v_grade, 'student', 'approved'
  );

  return new;
end;
$function$;

-- Keep the trigger function private; Supabase Auth invokes it as part of user creation.
revoke all on function public.handle_new_student() from public, anon, authenticated;

commit;

-- Required pre-production verification:
-- 1) Normal academy student registration still inserts an approved student profile.
-- 2) A server-created Auth user with app_metadata.account_type='institute_teacher'
--    creates no profiles row and cannot pass academy student role checks.
-- 3) An ordinary client cannot INSERT/SELECT teacher applications or mutate teacher accounts.
-- 4) Only the manager Edge Function can approve/reject/provision.
-- 5) Teacher login resolves username through institute_teacher_accounts, never profiles.
-- 6) Teacher A cannot read Teacher B's roster; no access to academy exam RPCs or student data.

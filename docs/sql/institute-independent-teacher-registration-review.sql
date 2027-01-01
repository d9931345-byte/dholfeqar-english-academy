-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Independent guest teacher applications and Auth identities.
-- This migration is separate from academy student registration and does not
-- change profiles.role or any academy RLS policy.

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

-- One row per subject-specific teacher record; one Auth user may own several rows.
create table if not exists public.institute_teacher_accounts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null unique references public.institute_teachers(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists institute_teacher_accounts_user_active_idx
  on public.institute_teacher_accounts(user_id) where is_active;

create table if not exists public.institute_teacher_logins (
  user_id uuid primary key references auth.users(id) on delete restrict,
  username text not null unique
    check (username = lower(username) and username ~ '^[a-z0-9_]{4,24}$'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.institute_teacher_applications enable row level security;
alter table public.institute_teacher_accounts enable row level security;
alter table public.institute_teacher_logins enable row level security;

revoke all on public.institute_teacher_applications from public, anon, authenticated;
revoke all on public.institute_teacher_accounts from public, anon, authenticated;
revoke all on public.institute_teacher_logins from public, anon, authenticated;
grant select on public.institute_teacher_accounts to authenticated;

drop policy if exists institute_teacher_accounts_manager_read on public.institute_teacher_accounts;
create policy institute_teacher_accounts_manager_read
  on public.institute_teacher_accounts for select to authenticated
  using ((select public.is_institute_admin()));

drop policy if exists institute_teacher_accounts_read_own on public.institute_teacher_accounts;
create policy institute_teacher_accounts_read_own
  on public.institute_teacher_accounts for select to authenticated
  using (user_id = (select auth.uid()) and is_active);

-- Only the trusted Edge Function writes application, mapping, and login rows.
-- The function verifies manager identity against institute_admins.
-- Public submission does not receive direct table privileges.

-- Preserve the exact existing student-trigger validation and insert behavior.
-- The only behavior change is the early return for server-created teacher users.
create or replace function public.handle_new_student()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
DECLARE
  v_grade text;
  v_full_name text;
  v_phone text;
  v_phone_digits text;
  v_city text;
  v_school text;
  v_name_parts integer;
BEGIN
  IF new.raw_app_meta_data ->> 'account_type' = 'institute_teacher' THEN
    RETURN new;
  END IF;

  v_grade := nullif(btrim(new.raw_user_meta_data ->> 'grade_level'), '');
  v_full_name := nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_phone := nullif(btrim(new.raw_user_meta_data ->> 'phone'), '');
  v_city := nullif(btrim(new.raw_user_meta_data ->> 'city'), '');
  v_school := nullif(btrim(new.raw_user_meta_data ->> 'school_name'), '');
  v_phone_digits := regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g');
  v_name_parts := CASE
    WHEN v_full_name IS NULL THEN 0
    ELSE cardinality(regexp_split_to_array(btrim(v_full_name), '[[:space:]]+'))
  END;

  IF v_full_name IS NULL OR v_name_parts < 4 THEN
    RAISE EXCEPTION 'يجب إدخال أربعة أسماء على الأقل';
  END IF;
  IF length(v_phone_digits) <> 11 THEN
    RAISE EXCEPTION 'رقم الهاتف يجب أن يتكون من 11 رقماً بالضبط';
  END IF;
  IF v_city IS NULL THEN
    RAISE EXCEPTION 'يرجى إدخال المدينة';
  END IF;
  IF v_school IS NULL THEN
    RAISE EXCEPTION 'يرجى إدخال اسم المدرسة';
  END IF;
  IF v_grade IS NULL OR v_grade NOT IN ('السادس الإعدادي','الخامس الإعدادي','الثالث المتوسط') THEN
    RAISE EXCEPTION 'يرجى اختيار الصف أو المرحلة الدراسية';
  END IF;

  INSERT INTO public.profiles (
    id, full_name, phone, city, school_name, grade_level, role, approval_status
  )
  VALUES (
    new.id, v_full_name, v_phone_digits, v_city, v_school, v_grade, 'student', 'approved'
  );

  RETURN new;
END;
$function$;

revoke all on function public.handle_new_student() from public, anon, authenticated;

commit;

-- Release tests:
-- 1) Normal student registration still creates the same approved student profile.
-- 2) Only server app_metadata.account_type='institute_teacher' skips that profile.
-- 3) No anon/authenticated direct access to application or login tables.
-- 4) Manager-only approval and provisioning; duplicate concurrent approval is blocked.
-- 5) One teacher identity can map to several subject-specific teacher records.
-- 6) Teacher cannot read another teacher's roster or academy student-only data.

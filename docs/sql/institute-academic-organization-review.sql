-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Academic organization foundation for GEEL AL-MUSTAQBAL INSTITUTE.
-- This file is a proposed schema only. Existing institute_applications and
-- institute_teachers are referenced without altering them.
-- No student is assigned to a class or teacher automatically.

begin;

create table if not exists public.institute_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  application_id uuid not null unique references public.institute_applications(id) on delete restrict,
  academic_year text not null,
  membership_type text not null default 'student'
    check (membership_type in ('student')),
  status text not null default 'approved'
    check (status in ('approved','suspended','archived')),
  approved_by uuid not null references auth.users(id) on delete restrict,
  approved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, academic_year, membership_type)
);

create table if not exists public.institute_subjects (
  id uuid primary key default gen_random_uuid(),
  subject_name text not null
    check (subject_name in ('اللغة الإنكليزية','الرياضيات','الفيزياء','الكيمياء','الأحياء','اللغة العربية','التربية الإسلامية')),
  stage text not null check (stage in ('sixth_preparatory','third_intermediate')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (subject_name, stage)
);

create table if not exists public.institute_classes (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null,
  stage text not null check (stage in ('sixth_preparatory','third_intermediate')),
  gender text not null check (gender in ('boys','girls')),
  class_name text not null check (char_length(btrim(class_name)) between 1 and 40),
  capacity integer not null default 25 check (capacity between 1 and 60),
  status text not null default 'active' check (status in ('active','inactive','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (academic_year, stage, gender, class_name)
);

-- Historical assignments: close the previous row with valid_to; never overwrite history.
create table if not exists public.institute_class_assignments (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  class_id uuid not null references public.institute_classes(id) on delete restrict,
  valid_from date not null default current_date,
  valid_to date,
  assigned_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from)
);
create unique index if not exists institute_one_current_class_per_student
  on public.institute_class_assignments(membership_id) where valid_to is null;

-- Each student selects one teacher for each subject; historical rows are retained.
create table if not exists public.institute_student_subjects (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  subject_id uuid not null references public.institute_subjects(id) on delete restrict,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  valid_from date not null default current_date,
  valid_to date,
  status text not null default 'active' check (status in ('active','paused','completed','cancelled')),
  assigned_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from)
);
create unique index if not exists institute_one_current_teacher_per_student_subject
  on public.institute_student_subjects(membership_id, subject_id)
  where valid_to is null and status = 'active';

alter table public.institute_memberships enable row level security;
alter table public.institute_subjects enable row level security;
alter table public.institute_classes enable row level security;
alter table public.institute_class_assignments enable row level security;
alter table public.institute_student_subjects enable row level security;

revoke all on public.institute_memberships, public.institute_subjects,
  public.institute_classes, public.institute_class_assignments,
  public.institute_student_subjects from public, anon, authenticated;

grant select, insert, update on public.institute_memberships,
  public.institute_subjects, public.institute_classes,
  public.institute_class_assignments, public.institute_student_subjects
  to authenticated;

drop policy if exists institute_memberships_manager_all on public.institute_memberships;
create policy institute_memberships_manager_all on public.institute_memberships
  for all to authenticated
  using ((select public.is_institute_admin()))
  with check ((select public.is_institute_admin()));

drop policy if exists institute_subjects_manager_all on public.institute_subjects;
create policy institute_subjects_manager_all on public.institute_subjects
  for all to authenticated
  using ((select public.is_institute_admin()))
  with check ((select public.is_institute_admin()));

drop policy if exists institute_classes_manager_all on public.institute_classes;
create policy institute_classes_manager_all on public.institute_classes
  for all to authenticated
  using ((select public.is_institute_admin()))
  with check ((select public.is_institute_admin()));

drop policy if exists institute_class_assignments_manager_all on public.institute_class_assignments;
create policy institute_class_assignments_manager_all on public.institute_class_assignments
  for all to authenticated
  using ((select public.is_institute_admin()))
  with check ((select public.is_institute_admin()));

drop policy if exists institute_student_subjects_manager_all on public.institute_student_subjects;
create policy institute_student_subjects_manager_all on public.institute_student_subjects
  for all to authenticated
  using ((select public.is_institute_admin()))
  with check ((select public.is_institute_admin()));

commit;

-- Before production use:
-- 1. Add transactional validation that class capacity is not exceeded and
--    class stage/gender matches the student's approved application.
-- 2. Validate teacher-subject-stage compatibility.
-- 3. Add least-privilege SELECT policies for students/teachers/guardians.
-- 4. Implement an approval transaction that creates membership from an
--    approved application; current review UI does not do this yet.
-- 5. Test policies and constraints using separate test identities.

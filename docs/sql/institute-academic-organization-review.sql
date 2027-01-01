-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Academic organization foundation for GEEL AL-MUSTAQBAL INSTITUTE.
-- This file is a proposed schema only. Existing institute_applications and
-- institute_teachers are referenced without altering them.
-- No student is assigned to a class or teacher automatically.

begin;

-- Canonical public.institute_memberships is defined only in
-- docs/sql/institute-phase1-foundation-review.sql. Do not recreate the
-- earlier student-only table here; academic organization depends on the
-- canonical four-type membership model and its manager-only approval RPC.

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
  -- Sixth Preparatory classes are split by scientific/literary branch.
  -- Third Intermediate has no branch and must keep branch NULL.
  branch text check (branch in ('scientific','literary')),
  class_name text not null check (char_length(btrim(class_name)) between 1 and 40),
  capacity integer not null default 25 check (capacity between 1 and 60),
  status text not null default 'active' check (status in ('active','inactive','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (stage = 'sixth_preparatory' and branch in ('scientific','literary'))
    or (stage = 'third_intermediate' and branch is null)
  ),
  unique (academic_year, stage, gender, branch, class_name)
);

-- Historical assignments: close the previous row with valid_to; never overwrite history.
-- NULL branch is valid only for Third Intermediate. Use a normalized
-- expression index because ordinary UNIQUE treats NULL values as distinct.
create unique index if not exists institute_classes_unique_section_identity
  on public.institute_classes (
    academic_year, stage, gender, coalesce(branch, 'no_branch'), class_name
  );

create table if not exists public.institute_class_assignments (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  class_id uuid not null references public.institute_classes(id) on delete restrict,
  valid_from timestamptz not null default now(),
  valid_to timestamptz,
  assigned_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to > valid_from)
);
create unique index if not exists institute_one_current_class_per_student
  on public.institute_class_assignments(membership_id) where valid_to is null;

-- Each student selects one teacher for each subject; historical rows are retained.
create table if not exists public.institute_student_subjects (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  subject_id uuid not null references public.institute_subjects(id) on delete restrict,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  valid_from timestamptz not null default now(),
  valid_to timestamptz,
  status text not null default 'active' check (status in ('active','paused','completed','cancelled')),
  assigned_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to > valid_from)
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

grant select, insert, update on public.institute_subjects,
  public.institute_classes to authenticated;

-- Assignment history is read-only through the Data API.
-- Writes are allowed only through the manager-checked atomic RPCs below.
grant select on public.institute_class_assignments,
  public.institute_student_subjects to authenticated;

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

-- Keep all schema and function definitions in one review transaction.
-- Before production use:
-- 1. Add transactional validation that class capacity is not exceeded and
--    class stage/gender/branch matches the student's approved application.
-- 2. Validate teacher-subject-stage compatibility.
-- 3. Add least-privilege SELECT policies for students/teachers/guardians.
-- 4. Implement an approval transaction that creates membership from an
--    approved application; current review UI does not do this yet.
-- 5. Test policies and constraints using separate test identities.


-- Manager-only atomic allocation: class + one teacher per selected subject.
-- p_subject_assignments format:
-- [{"subject_id":"uuid","teacher_id":"uuid"}, ...]
create or replace function public.institute_assign_student(
  p_membership_id uuid,
  p_class_id uuid,
  p_subject_assignments jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  v_membership public.institute_memberships%rowtype;
  v_application public.institute_applications%rowtype;
  v_class public.institute_classes%rowtype;
  v_item jsonb;
  v_subject public.institute_subjects%rowtype;
  v_teacher public.institute_teachers%rowtype;
  v_current_count integer;
  v_subject_count integer := 0;
begin
  if (select auth.uid()) is null
     or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may allocate students'
      using errcode = '42501';
  end if;

  if jsonb_typeof(p_subject_assignments) is distinct from 'array'
     or jsonb_array_length(p_subject_assignments) not between 1 and 7 then
    raise exception 'At least one subject and teacher assignment is required';
  end if;

  select * into v_membership
    from public.institute_memberships
   where id = p_membership_id
     and membership_type = 'student'
     and status = 'approved'
   for update;
  if not found then
    raise exception 'Approved student membership not found';
  end if;

  select * into v_application
    from public.institute_applications
   where id = v_membership.application_id;
  if not found or v_application.status <> 'approved' then
    raise exception 'The linked application is not approved';
  end if;

  select * into v_class
    from public.institute_classes
   where id = p_class_id
     and status = 'active'
   for update;
  if not found then
    raise exception 'Active class not found';
  end if;

  if v_class.academic_year <> v_membership.academic_year
     or v_class.stage <> v_application.stage
     or v_class.gender <> v_application.gender
     or v_class.branch is distinct from v_application.branch then
    raise exception 'Class year, stage, gender, or branch does not match the student';
  end if;

  select count(*) into v_current_count
    from public.institute_class_assignments a
   where a.class_id = p_class_id and a.valid_to is null;
  if v_current_count >= v_class.capacity then
    raise exception 'Class capacity has been reached';
  end if;

  if exists (
    select 1 from public.institute_class_assignments a
     where a.membership_id = p_membership_id and a.valid_to is null
  ) then
    raise exception 'Student already has a current class assignment';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_subject_assignments) as elems(value)
     group by value->>'subject_id'
    having count(*) > 1
  ) then
    raise exception 'Duplicate subject assignment';
  end if;

  insert into public.institute_class_assignments
    (membership_id, class_id, assigned_by)
  values (p_membership_id, p_class_id, (select auth.uid()));

  for v_item in select value from jsonb_array_elements(p_subject_assignments)
  loop
    if not (v_item ? 'subject_id' and v_item ? 'teacher_id') then
      raise exception 'Each subject assignment requires subject_id and teacher_id';
    end if;

    select * into v_subject
      from public.institute_subjects
     where id = (v_item->>'subject_id')::uuid
       and stage = v_application.stage
       and is_active;
    if not found then
      raise exception 'Subject is not active for this student stage';
    end if;

    if not exists (
      select 1
        from jsonb_array_elements(v_application.subject_choices) as choices(value)
       where value->>'subject' = v_subject.subject_name
    ) then
      raise exception 'Assigned subject was not selected in the application';
    end if;

    select * into v_teacher
      from public.institute_teachers
     where id = (v_item->>'teacher_id')::uuid
       and subject = v_subject.subject_name
       and is_active;
    if not found then
      raise exception 'Selected teacher is not active for this subject';
    end if;

    insert into public.institute_student_subjects
      (membership_id, subject_id, teacher_id, assigned_by)
    values
      (p_membership_id, v_subject.id, v_teacher.id, (select auth.uid()));

    v_subject_count := v_subject_count + 1;
  end loop;

  if v_subject_count <> jsonb_array_length(v_application.subject_choices) then
    raise exception 'Every subject selected in the application must be assigned exactly once';
  end if;
end;
$func$;

revoke all on function public.institute_assign_student(uuid, uuid, jsonb)
  from public, anon;
grant execute on function public.institute_assign_student(uuid, uuid, jsonb)
  to authenticated;

-- Before production use, test concurrent allocation to the same class and
-- membership, malformed JSON, teacher inactivity, and stage/gender/branch mismatch.
-- RLS policies for student/teacher/guardian reads must be designed separately.


-- Seed the institute subject catalogue for both approved stages.
-- Safe to run repeatedly; existing subject rows are preserved.
insert into public.institute_subjects (subject_name, stage, is_active)
select subjects.subject_name, stages.stage, true
from (values
  ('اللغة الإنكليزية'), ('الرياضيات'), ('الفيزياء'), ('الكيمياء'),
  ('الأحياء'), ('اللغة العربية'), ('التربية الإسلامية')
) as subjects(subject_name)
cross join (values ('sixth_preparatory'), ('third_intermediate')) as stages(stage)
on conflict (subject_name, stage) do nothing;


-- Historical transfer workflow.
-- Replaces the current class and/or subject teachers atomically while
-- retaining every previous assignment row with valid_to timestamps.
create or replace function public.institute_transfer_student(
  p_membership_id uuid,
  p_class_id uuid,
  p_subject_assignments jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  v_membership public.institute_memberships%rowtype;
  v_application public.institute_applications%rowtype;
  v_class public.institute_classes%rowtype;
  v_item jsonb;
  v_subject public.institute_subjects%rowtype;
  v_teacher public.institute_teachers%rowtype;
  v_current_count integer;
  v_subject_count integer := 0;
  v_now timestamptz := now();
begin
  if (select auth.uid()) is null
     or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may transfer students'
      using errcode = '42501';
  end if;

  if jsonb_typeof(p_subject_assignments) is distinct from 'array'
     or jsonb_array_length(p_subject_assignments) not between 1 and 7 then
    raise exception 'A complete subject and teacher assignment is required';
  end if;

  select * into v_membership
    from public.institute_memberships
   where id = p_membership_id
     and membership_type = 'student'
     and status = 'approved'
   for update;
  if not found then raise exception 'Approved student membership not found'; end if;

  select * into v_application
    from public.institute_applications
   where id = v_membership.application_id;
  if not found or v_application.status <> 'approved' then
    raise exception 'The linked application is not approved';
  end if;

  select * into v_class
    from public.institute_classes
   where id = p_class_id and status = 'active'
   for update;
  if not found then raise exception 'Active class not found'; end if;

  if v_class.academic_year <> v_membership.academic_year
     or v_class.stage <> v_application.stage
     or v_class.gender <> v_application.gender
     or v_class.branch is distinct from v_application.branch then
    raise exception 'Class year, stage, gender, or branch does not match the student';
  end if;

  select count(*) into v_current_count
    from public.institute_class_assignments a
   where a.class_id = p_class_id
     and a.valid_to is null
     and a.membership_id <> p_membership_id;
  if v_current_count >= v_class.capacity then
    raise exception 'Class capacity has been reached';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_subject_assignments) as elems(value)
     group by value->>'subject_id' having count(*) > 1
  ) then raise exception 'Duplicate subject assignment'; end if;

  if jsonb_array_length(p_subject_assignments) <>
     jsonb_array_length(coalesce(v_application.subject_choices, '[]'::jsonb)) then
    raise exception 'Every selected subject must be assigned exactly once';
  end if;

  -- Validate the entire new assignment before closing any existing history.
  for v_item in select value from jsonb_array_elements(p_subject_assignments)
  loop
    if not (v_item ? 'subject_id' and v_item ? 'teacher_id') then
      raise exception 'Each subject assignment requires subject_id and teacher_id';
    end if;

    select * into v_subject
      from public.institute_subjects
     where id = (v_item->>'subject_id')::uuid
       and stage = v_application.stage and is_active;
    if not found then raise exception 'Subject is not active for this student stage'; end if;

    if not exists (
      select 1 from jsonb_array_elements(v_application.subject_choices) as choices(value)
       where value->>'subject' = v_subject.subject_name
    ) then raise exception 'Assigned subject was not selected in the application'; end if;

    select * into v_teacher
      from public.institute_teachers
     where id = (v_item->>'teacher_id')::uuid
       and subject = v_subject.subject_name and is_active;
    if not found then raise exception 'Selected teacher is not active for this subject'; end if;

    v_subject_count := v_subject_count + 1;
  end loop;

  if exists (
    select 1
      from jsonb_array_elements(v_application.subject_choices) as choices(value)
     where not exists (
       select 1
         from jsonb_array_elements(p_subject_assignments) as assignments(value)
         join public.institute_subjects s
           on s.id = (assignments.value->>'subject_id')::uuid
        where s.subject_name = choices.value->>'subject'
          and s.stage = v_application.stage
     )
  ) then raise exception 'A selected subject is missing from the new assignment'; end if;

  update public.institute_class_assignments
     set valid_to = v_now
   where membership_id = p_membership_id and valid_to is null;

  insert into public.institute_class_assignments
    (membership_id, class_id, valid_from, assigned_by)
  values (p_membership_id, p_class_id, v_now, (select auth.uid()));

  update public.institute_student_subjects
     set valid_to = v_now, status = 'completed'
   where membership_id = p_membership_id
     and valid_to is null and status = 'active';

  for v_item in select value from jsonb_array_elements(p_subject_assignments)
  loop
    insert into public.institute_student_subjects
      (membership_id, subject_id, teacher_id, valid_from, assigned_by)
    values (
      p_membership_id,
      (v_item->>'subject_id')::uuid,
      (v_item->>'teacher_id')::uuid,
      v_now,
      (select auth.uid())
    );
  end loop;
end;
$func$;

revoke all on function public.institute_transfer_student(uuid, uuid, jsonb)
  from public, anon;
grant execute on function public.institute_transfer_student(uuid, uuid, jsonb)
  to authenticated;

-- Test transfer into a full class, same-class teacher change, repeated transfer,
-- mismatched stage/gender/branch, and rollback after an invalid teacher before production.


-- Student-safe academic profile and current subject/teacher projection.
-- No direct client access to institute_applications is required or granted.
create or replace function public.institute_get_my_academic_profile_v2()
returns table (
  membership_id uuid,
  academic_year text,
  membership_status text,
  student_name text,
  school_name text,
  stage text,
  gender text,
  branch text,
  class_name text,
  subject_name text,
  teacher_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  return query
  select m.id, m.academic_year, m.status,
         app.student_name, app.school_name, app.stage, app.gender, app.branch,
         cls.class_name, subj.subject_name, teacher.full_name
    from public.institute_memberships m
    join public.institute_applications app on app.id = m.application_id
    left join public.institute_class_assignments ca
      on ca.membership_id = m.id and ca.valid_to is null
    left join public.institute_classes cls on cls.id = ca.class_id
    left join public.institute_student_subjects ss
      on ss.membership_id = m.id and ss.valid_to is null and ss.status = 'active'
    left join public.institute_subjects subj on subj.id = ss.subject_id
    left join public.institute_teachers teacher
      on teacher.id = ss.teacher_id and teacher.is_active
   where m.user_id = v_actor
     and m.membership_type = 'student'
     and m.status = 'approved'
     and app.status = 'approved'
   order by m.academic_year desc, subj.subject_name nulls last;
end;
$function$;

revoke all on function public.institute_get_my_academic_profile_v2()
  from public, anon;
grant execute on function public.institute_get_my_academic_profile_v2()
  to authenticated;

rollback;

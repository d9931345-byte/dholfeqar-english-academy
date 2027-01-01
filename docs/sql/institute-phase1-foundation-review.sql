-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Phase 1 consolidated Institute foundation review:
--   * one canonical four-type membership table;
--   * manager-only, atomic student application approval.
-- Reconciled to the currently inspected production institute_applications,
-- institute_teachers, institute_teacher_accounts, institute_admins schemas.
-- Existing Academy tables, profiles.role, application columns, and teacher
-- identity tables are not recreated or modified.
--
-- This file is deliberately transactional and ends with ROLLBACK.
-- It is a review artifact, not a deployable migration.

begin;

-- Enforce the manager-approved four-name registration rule at the database
-- boundary too, not only in the browser. Preflight found zero existing rows
-- in the inspected production table on 2027-01-01; recheck before any release.
alter table public.institute_applications
  add constraint institute_applications_student_name_min_four_parts_check
  check (
    array_length(regexp_split_to_array(btrim(student_name), E'\\s+'), 1) >= 4
  ) not valid;
alter table public.institute_applications
  validate constraint institute_applications_student_name_min_four_parts_check;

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

-- The approval operation is atomic: application review state and membership
-- creation either both commit or both roll back. It is idempotent only when
-- the existing approved application and membership agree exactly.
create function public.institute_approve_student_application(
  p_application_id uuid,
  p_manager_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_application public.institute_applications%rowtype;
  v_membership public.institute_memberships%rowtype;
  v_membership_id uuid;
  v_now timestamptz := statement_timestamp();
begin
  if (select auth.uid()) is null
     or not exists (
       select 1 from public.institute_admins ia
        where ia.user_id = (select auth.uid())
     ) then
    raise exception 'Only an institute manager may approve applications'
      using errcode = '42501';
  end if;

  select *
    into v_application
    from public.institute_applications
   where id = p_application_id
   for update;

  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;

  select m.*
    into v_membership
    from public.institute_memberships m
   where m.application_id = v_application.id
     and m.membership_type = 'student'
   for update;

  if found then
    if v_application.status <> 'approved'
       or v_membership.status <> 'approved'
       or v_membership.user_id <> v_application.user_id
       or v_membership.academic_year <> v_application.academic_year
       or v_membership.approved_by is null
       or v_membership.approved_at is null then
      raise exception 'Application and membership are inconsistent; manager review required';
    end if;
    return v_membership.id;
  end if;

  if v_application.status <> 'pending' then
    raise exception 'Only pending applications can be approved';
  end if;

  if exists (
    select 1
      from public.institute_memberships m
     where m.user_id = v_application.user_id
       and m.academic_year = v_application.academic_year
       and m.membership_type = 'student'
  ) then
    raise exception 'A student membership already exists for this account and academic year; manager review required';
  end if;

  update public.institute_applications
     set status = 'approved',
         reviewed_by = (select auth.uid()),
         reviewed_at = v_now,
         manager_note = nullif(left(btrim(coalesce(p_manager_note, '')), 1000), ''),
         updated_at = v_now
   where id = v_application.id;

  insert into public.institute_memberships (
    user_id, academic_year, membership_type, status,
    application_id, teacher_id, approved_by, approved_at,
    created_at, updated_at
  ) values (
    v_application.user_id, v_application.academic_year, 'student', 'approved',
    v_application.id, null, (select auth.uid()), v_now, v_now, v_now
  )
  returning id into v_membership_id;

  return v_membership_id;
end;
$function$;

revoke all on function public.institute_approve_student_application(uuid, text)
  from public, anon;
grant execute on function public.institute_approve_student_application(uuid, text)
  to authenticated;


-- Manager-only rejection RPC. Avoids relying on a direct authenticated
-- UPDATE grant for institute_applications.
create function public.institute_reject_student_application(
  p_application_id uuid,
  p_manager_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_now timestamptz := statement_timestamp();
  v_status text;
begin
  if (select auth.uid()) is null
     or not exists (
       select 1 from public.institute_admins ia
        where ia.user_id = (select auth.uid())
     ) then
    raise exception 'Only an institute manager may reject applications'
      using errcode = '42501';
  end if;

  select status into v_status
    from public.institute_applications
   where id = p_application_id
   for update;
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if v_status <> 'pending' then
    raise exception 'Only pending applications can be rejected';
  end if;
  if exists (
    select 1 from public.institute_memberships m
     where m.application_id = p_application_id
  ) then
    raise exception 'Application already has a membership; manager review required';
  end if;

  update public.institute_applications
     set status = 'rejected',
         reviewed_by = (select auth.uid()),
         reviewed_at = v_now,
         manager_note = nullif(left(btrim(coalesce(p_manager_note, '')), 1000), ''),
         updated_at = v_now
   where id = p_application_id and status = 'pending';
  if not found then
    raise exception 'Application state changed; refresh and retry';
  end if;
end;
$function$;

revoke all on function public.institute_reject_student_application(uuid, text)
  from public, anon;
grant execute on function public.institute_reject_student_application(uuid, text)
  to authenticated;


-- Teacher membership is created by the trusted teacher-provisioning Edge
-- Function after Auth, teacher, account mapping, and login records exist.
-- The function is executable only by service_role; it validates the manager
-- identity recorded by the already-authenticated Edge Function and the exact
-- active teacher mapping before creating the approved 2026-2027 membership.
create function public.institute_ensure_teacher_membership(
  p_teacher_id uuid,
  p_user_id uuid,
  p_manager_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_membership public.institute_memberships%rowtype;
  v_membership_id uuid;
  v_now timestamptz := statement_timestamp();
  v_year constant text := '2026-2027';
begin
  if p_manager_id is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = p_manager_id
  ) then
    raise exception 'A verified institute manager identity is required'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
      from public.institute_teacher_accounts a
      join public.institute_teachers t on t.id = a.teacher_id
     where a.teacher_id = p_teacher_id
       and a.user_id = p_user_id
       and a.is_active
       and t.is_active
  ) then
    raise exception 'Active teacher and Auth account mapping do not match';
  end if;

  select m.* into v_membership
    from public.institute_memberships m
   where m.teacher_id = p_teacher_id
     and m.academic_year = v_year
     and m.membership_type = 'teacher'
   for update;

  if found then
    if v_membership.user_id <> p_user_id
       or v_membership.status <> 'approved'
       or v_membership.approved_by is null
       or v_membership.approved_at is null then
      raise exception 'Existing teacher membership is inconsistent; manager reconciliation required';
    end if;
    return v_membership.id;
  end if;

  if exists (
    select 1 from public.institute_memberships m
     where m.user_id = p_user_id
       and m.academic_year = v_year
       and m.membership_type = 'teacher'
  ) then
    raise exception 'Auth account already has a different teacher membership for this year';
  end if;

  insert into public.institute_memberships (
    user_id, academic_year, membership_type, status,
    application_id, teacher_id, approved_by, approved_at,
    created_at, updated_at
  ) values (
    p_user_id, v_year, 'teacher', 'approved',
    null, p_teacher_id, p_manager_id, v_now, v_now, v_now
  )
  returning id into v_membership_id;

  return v_membership_id;
end;
$function$;

revoke all on function public.institute_ensure_teacher_membership(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.institute_ensure_teacher_membership(uuid, uuid, uuid)
  to service_role;

-- REQUIRED BEFORE ANY RELEASE:
-- 1. Recheck the production schema, indexes, grants, RLS, and application rows.
-- 2. Add guardian/employee provisioning RPCs in separate reviewed work; the teacher membership RPC above is wired to the trusted Edge Function.
-- 3. Test concurrent approval, retry, rejected/pending state, and inconsistent
--    existing records with synthetic users in an isolated Supabase project.
-- 4. Verify function owner and EXECUTE ACL with authenticated manager JWT.
-- 5. Verify applicant/student/unrelated users cannot read other memberships.
-- 5a. Test manager-only rejection RPC, concurrent reject/approve, and four-name DB constraint.
-- 6. Never grant teachers access to institute_applications.
-- 7. Confirm the membership model against class/subject and finance designs.
-- 8. Verify the service_role-only teacher membership RPC through the Edge Function with success, retry, mismatch, and uncertain-response tests.\n-- 9. Obtain explicit user approval before preparing or applying a live migration.

rollback;

-- No persistent database objects are created by this review artifact.

-- REVIEW-ONLY: transactional student application approval RPC
-- DO NOT RUN ON PRODUCTION.
--
-- Preconditions:
-- 1. The canonical public.institute_memberships table has been reviewed and
--    created with the exact columns used below.
-- 2. Existing production public.institute_applications schema is unchanged.
-- 3. This function is tested with real authenticated JWT claims in isolation.
--
-- Existing application columns used:
-- id, user_id, academic_year, status, reviewed_by, reviewed_at,
-- manager_note, updated_at.
--
-- Expected membership columns:
-- id, user_id, academic_year, membership_type, status, application_id,
-- teacher_id, approved_by, approved_at, created_at, updated_at.

begin;

create or replace function public.institute_approve_student_application(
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
  v_membership_id uuid;
begin
  -- Do not trust a client-supplied manager ID. Resolve the caller from JWT.
  if (select auth.uid()) is null
     or not exists (
       select 1
         from public.institute_admins ia
        where ia.user_id = (select auth.uid())
     ) then
    raise exception 'Only an institute manager may approve applications'
      using errcode = '42501';
  end if;

  -- Serialize concurrent approvals of the same application.
  select *
    into v_application
    from public.institute_applications
   where id = p_application_id
   for update;

  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;

  -- Idempotent retry: if the application was already approved and its
  -- membership exists, return the same membership instead of duplicating it.
  select m.id
    into v_membership_id
    from public.institute_memberships m
   where m.application_id = v_application.id
     and m.membership_type = 'student';

  if v_membership_id is not null then
    if v_application.status <> 'approved' then
      raise exception 'Inconsistent application and membership state; manager review required';
    end if;
    return v_membership_id;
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
    raise exception 'Student membership already exists for this account and academic year';
  end if;

  -- Keep application review and membership creation in one transaction.
  update public.institute_applications
     set status = 'approved',
         reviewed_by = (select auth.uid()),
         reviewed_at = statement_timestamp(),
         manager_note = nullif(left(btrim(coalesce(p_manager_note, '')), 1000), ''),
         updated_at = statement_timestamp()
   where id = v_application.id;

  insert into public.institute_memberships (
    user_id,
    academic_year,
    membership_type,
    status,
    application_id,
    teacher_id,
    approved_by,
    approved_at,
    created_at,
    updated_at
  ) values (
    v_application.user_id,
    v_application.academic_year,
    'student',
    'approved',
    v_application.id,
    null,
    (select auth.uid()),
    statement_timestamp(),
    statement_timestamp(),
    statement_timestamp()
  )
  returning id into v_membership_id;

  return v_membership_id;
end;
$function$;

-- SECURITY DEFINER function must not be callable by anon or PUBLIC.
revoke all on function public.institute_approve_student_application(uuid, text)
  from public, anon;
grant execute on function public.institute_approve_student_application(uuid, text)
  to authenticated;

commit;

-- Before production:
-- - verify function owner and that no untrusted role can alter the function;
-- - confirm exact canonical membership column names and constraints;
-- - ensure only the manager can execute it through a real JWT;
-- - test concurrent calls, safe retries, rejected applications, duplicate
--   membership, and rollback if the membership insert fails;
-- - ensure application status and membership are always consistent;
-- - ensure no direct authenticated UPDATE grant is needed for applications;
-- - test manager-note length and whitespace handling;
-- - review SECURITY DEFINER ACL and fixed search_path.

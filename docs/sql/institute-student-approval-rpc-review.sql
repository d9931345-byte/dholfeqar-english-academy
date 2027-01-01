-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Manager-only atomic approval of an existing student application.
-- Requires the reviewed canonical public.institute_memberships table.
-- Does not alter institute_applications columns or grant direct UPDATE.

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

  -- Retry is safe only when the existing application and membership agree
  -- completely. Do not silently repair inconsistent states in this RPC.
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

commit;

-- Preconditions and tests:
-- * canonical table and exact columns exist;
-- * only manager JWT can execute; anon/PUBLIC cannot;
-- * approval and membership insert rollback together on any failure;
-- * concurrent attempts yield one membership; safe retry returns same id;
-- * application/member user_id and academic_year mismatch is rejected;
-- * rejected/non-pending applications are rejected;
-- * conflicting pre-existing membership is not auto-repaired;
-- * function owner, schema privileges, and EXECUTE ACL are reviewed;
-- * no direct authenticated UPDATE grant is added to institute_applications.

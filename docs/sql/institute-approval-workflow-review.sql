-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Transactional approval workflow for GEEL AL-MUSTAQBAL INSTITUTE.
-- Depends on institute_memberships from
-- docs/sql/institute-academic-organization-review.sql.
-- Existing academy tables and profiles.role are not modified.

begin;

create or replace function public.institute_approve_application(
  p_application_id uuid,
  p_manager_note text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $func$
declare
  v_application public.institute_applications%rowtype;
  v_membership_id uuid;
begin
  if (select auth.uid()) is null
     or not (select public.is_institute_admin()) then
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

  -- A retry after a successful approval returns the same membership.
  select id into v_membership_id
    from public.institute_memberships
   where application_id = p_application_id;

  if v_membership_id is not null then
    if v_application.status <> 'approved' then
      raise exception 'Membership exists but application is not approved; manual review required';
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
    raise exception 'This account already has an institute student membership for this academic year';
  end if;

  update public.institute_applications
     set status = 'approved',
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         manager_note = nullif(btrim(p_manager_note), ''),
         updated_at = now()
   where id = p_application_id;

  insert into public.institute_memberships (
    user_id, application_id, academic_year, membership_type,
    status, approved_by, approved_at
  ) values (
    v_application.user_id, v_application.id, v_application.academic_year,
    'student', 'approved', (select auth.uid()), now()
  )
  returning id into v_membership_id;

  return v_membership_id;
end;
$func$;

revoke all on function public.institute_approve_application(uuid, text)
  from public, anon;
grant execute on function public.institute_approve_application(uuid, text)
  to authenticated;

commit;

-- Review/test checklist before production:
-- 1. Confirm the membership table and manager-all RLS policy exist.
-- 2. Test as the assigned manager, a normal applicant, anon, and a second manager.
-- 3. Verify concurrent approval attempts create exactly one membership.
-- 4. Verify rejected applications cannot be approved through this function.
-- 5. UI must call this RPC instead of directly updating application status.
-- 6. Student class/teacher allocation remains a separate manager action.

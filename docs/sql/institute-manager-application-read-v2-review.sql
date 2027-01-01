-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Manager-only application read model. Avoids direct client reads from the
-- sensitive institute_applications table and exposes only fields required
-- by the manager's application and accepted-student panels.
begin;

create or replace function public.institute_list_manager_applications_v2(
  p_status text default null,
  p_limit integer default 300
)
returns table (
  id uuid,
  student_name text,
  school_name text,
  stage text,
  gender text,
  branch text,
  student_phone text,
  home_address text,
  guardian_name text,
  guardian_phone text,
  subject_choices jsonb,
  status text,
  manager_note text,
  created_at timestamptz,
  reviewed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is null
     or not exists (
       select 1 from public.institute_admins ia
       where ia.user_id = (select auth.uid())
     ) then
    raise exception 'Only an institute manager may view applications'
      using errcode = '42501';
  end if;

  if p_status is not null
     and p_status not in ('pending','approved','rejected') then
    raise exception 'Invalid application status';
  end if;

  return query
  select a.id, a.student_name, a.school_name, a.stage, a.gender,
         a.branch, a.student_phone, a.home_address, a.guardian_name,
         a.guardian_phone, a.subject_choices, a.status, a.manager_note,
         a.created_at, a.reviewed_at
    from public.institute_applications a
   where p_status is null or a.status = p_status
   order by a.created_at desc, a.id
   limit greatest(1, least(coalesce(p_limit, 300), 500));
end;
$function$;

revoke all on function public.institute_list_manager_applications_v2(text, integer)
  from public, anon;
grant execute on function public.institute_list_manager_applications_v2(text, integer)
  to authenticated;

commit;

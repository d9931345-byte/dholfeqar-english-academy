-- REVIEW ONLY — replacement adds active employees to the manager finance selector projection.
begin;
create or replace function public.institute_list_manager_finance_options_v2()
returns table (option_type text, record_id uuid, display_name text, detail text)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  return query
  select 'student'::text, m.id, a.student_name, m.academic_year
    from public.institute_memberships m
    join public.institute_applications a on a.id = m.application_id
   where m.membership_type = 'student' and m.status = 'approved' and a.status = 'approved'
  union all
  select 'teacher'::text, t.id, t.full_name, t.subject
    from public.institute_teachers t where t.is_active
  union all
  select 'employee'::text, e.id, e.full_name, e.job_title
    from public.institute_employees e where e.is_active
  order by 1, 3;
end;
$function$;
revoke all on function public.institute_list_manager_finance_options_v2() from public, anon;
grant execute on function public.institute_list_manager_finance_options_v2() to authenticated;
commit;

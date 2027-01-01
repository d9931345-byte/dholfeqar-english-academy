-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Manager dashboard counters; no direct application-table count access needed.
begin;

create or replace function public.institute_get_manager_dashboard_metrics_v2()
returns table (
  pending_applications bigint,
  approved_applications bigint,
  active_teachers bigint,
  rejected_applications bigint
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
    raise exception 'Only an institute manager may view dashboard metrics'
      using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.institute_applications a where a.status = 'pending'),
    (select count(*) from public.institute_applications a where a.status = 'approved'),
    (select count(*) from public.institute_teachers t where t.is_active),
    (select count(*) from public.institute_applications a where a.status = 'rejected');
end;
$function$;

revoke all on function public.institute_get_manager_dashboard_metrics_v2()
  from public, anon;
grant execute on function public.institute_get_manager_dashboard_metrics_v2()
  to authenticated;

commit;

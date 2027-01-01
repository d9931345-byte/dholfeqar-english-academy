-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Bounded manager-only operational expense history.
begin;
create or replace function public.institute_list_manager_expenses_v2(p_limit integer default 200)
returns table (
  expense_id uuid, category text, description text, amount_iqd integer,
  payment_method text, spent_at timestamptz, external_reference text
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  return query
  select e.id, e.category, e.description, e.amount_iqd,
         e.payment_method, e.spent_at, e.external_reference
    from public.institute_expenses e
   order by e.spent_at desc, e.id desc
   limit greatest(1,least(coalesce(p_limit,200),500));
end;
$function$;
revoke all on function public.institute_list_manager_expenses_v2(integer) from public, anon;
grant execute on function public.institute_list_manager_expenses_v2(integer) to authenticated;
commit;

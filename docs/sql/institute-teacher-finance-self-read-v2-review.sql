-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Teacher self-service finance summary, scoped through active teacher account mapping.
begin;
create or replace function public.institute_get_my_teacher_finance_v2()
returns table (earned_iqd bigint, paid_iqd bigint, remaining_iqd bigint)
language plpgsql stable security definer set search_path = ''
as $function$
declare v_teacher_id uuid;
begin
  select ta.teacher_id into v_teacher_id
    from public.institute_teacher_accounts ta
    join public.institute_teachers t on t.id = ta.teacher_id and t.is_active
   where ta.user_id = (select auth.uid()) and ta.is_active
     and exists (
       select 1 from public.institute_memberships tm
        where tm.user_id = ta.user_id and tm.teacher_id = ta.teacher_id
          and tm.membership_type = 'teacher' and tm.status = 'approved'
     )
   limit 1;
  if v_teacher_id is null then
    raise exception 'Active teacher account required' using errcode = '42501';
  end if;
  return query
  select coalesce((select sum(e.teacher_earning_iqd)::bigint
                     from public.institute_teacher_earnings e where e.teacher_id = v_teacher_id),0),
         coalesce((select sum(pa.allocated_iqd)::bigint
                     from public.institute_teacher_payout_allocations pa
                     join public.institute_teacher_payouts p on p.id = pa.payout_id
                    where p.teacher_id = v_teacher_id),0),
         greatest(0,
           coalesce((select sum(e.teacher_earning_iqd)::bigint
                       from public.institute_teacher_earnings e where e.teacher_id = v_teacher_id),0)
           - coalesce((select sum(pa.allocated_iqd)::bigint
                         from public.institute_teacher_payout_allocations pa
                         join public.institute_teacher_payouts p on p.id = pa.payout_id
                        where p.teacher_id = v_teacher_id),0));
end;
$function$;
revoke all on function public.institute_get_my_teacher_finance_v2() from public, anon;
grant execute on function public.institute_get_my_teacher_finance_v2() to authenticated;
commit;

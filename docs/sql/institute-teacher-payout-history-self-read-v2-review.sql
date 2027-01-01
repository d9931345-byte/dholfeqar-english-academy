-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Teacher-scoped payout history; resolves teacher identity from the active Auth mapping.
begin;
create or replace function public.institute_list_my_teacher_payouts_v2(p_limit integer default 100)
returns table (
  payout_id uuid, amount_iqd integer, payment_method text,
  paid_at timestamptz, external_reference text, notes text
)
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
  select p.id, p.amount_iqd, p.payment_method, p.paid_at,
         p.external_reference, p.notes
    from public.institute_teacher_payouts p
   where p.teacher_id = v_teacher_id
   order by p.paid_at desc, p.id desc
   limit greatest(1,least(coalesce(p_limit,100),200));
end;
$function$;
revoke all on function public.institute_list_my_teacher_payouts_v2(integer) from public, anon;
grant execute on function public.institute_list_my_teacher_payouts_v2(integer) to authenticated;
commit;

-- Isolated tests required: anon denied; unrelated authenticated user denied;
-- active mapped teacher sees only their payouts; inactive mapping/teacher denied;
-- limit is bounded; payout history reconciles to the paid total in the summary.

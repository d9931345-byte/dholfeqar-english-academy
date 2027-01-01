-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Manager-scoped option lists and finance report read models.
begin;

create or replace function public.institute_list_manager_finance_options_v2()
returns table (
  option_type text, record_id uuid, display_name text, detail text
)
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
  order by 1, 3;
end;
$function$;

create or replace function public.institute_get_manager_finance_dashboard_v2()
returns table (
  receipts_iqd numeric, allocated_iqd numeric, receipt_credit_unapplied_iqd numeric,
  student_unpaid_iqd numeric, teacher_earned_iqd numeric, teacher_unpaid_iqd numeric,
  institute_share_iqd numeric, expenses_iqd numeric, payroll_paid_iqd numeric,
  institute_net_share_iqd numeric, cash_balance_iqd numeric, mastercard_balance_iqd numeric,
  total_cash_and_card_balance_iqd numeric, receipt_count bigint
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  return query
  select v.receipts_iqd::numeric, v.allocated_iqd::numeric,
         v.receipt_credit_unapplied_iqd::numeric, v.student_unpaid_iqd::numeric,
         v.teacher_earned_iqd::numeric, v.teacher_unpaid_iqd::numeric,
         v.institute_share_iqd::numeric, v.expenses_iqd::numeric,
         v.payroll_paid_iqd::numeric, v.institute_net_share_iqd::numeric,
         v.cash_balance_iqd::numeric, v.mastercard_balance_iqd::numeric,
         v.total_cash_and_card_balance_iqd::numeric, v.receipt_count::bigint
    from public.institute_finance_dashboard_v v
   limit 1;
end;
$function$;

create or replace function public.institute_list_manager_monthly_finance_v2()
returns table (
  month date, receipts_iqd numeric, receipt_count bigint, allocated_iqd numeric,
  teacher_share_iqd numeric, institute_share_iqd numeric, expenses_iqd numeric,
  payroll_paid_iqd numeric, institute_net_share_iqd numeric,
  ledger_in_iqd numeric, ledger_out_iqd numeric
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  return query
  select v.month::date, v.receipts_iqd::numeric, v.receipt_count::bigint,
         v.allocated_iqd::numeric, v.teacher_share_iqd::numeric,
         v.institute_share_iqd::numeric, v.expenses_iqd::numeric,
         v.payroll_paid_iqd::numeric, v.institute_net_share_iqd::numeric,
         v.ledger_in_iqd::numeric, v.ledger_out_iqd::numeric
    from public.institute_finance_monthly_v v
   order by v.month desc limit 24;
end;
$function$;

revoke all on function public.institute_list_manager_finance_options_v2() from public, anon;
revoke all on function public.institute_get_manager_finance_dashboard_v2() from public, anon;
revoke all on function public.institute_list_manager_monthly_finance_v2() from public, anon;
grant execute on function public.institute_list_manager_finance_options_v2() to authenticated;
grant execute on function public.institute_get_manager_finance_dashboard_v2() to authenticated;
grant execute on function public.institute_list_manager_monthly_finance_v2() to authenticated;

commit;

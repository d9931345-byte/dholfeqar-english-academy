-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Manager-only receipt and payroll read projections.
begin;

create or replace function public.institute_list_manager_receipts_v2(p_limit integer default 200)
returns table (
  receipt_id uuid, receipt_number text, student_name text, amount_iqd integer,
  payment_method text, received_at timestamptz, payer_name text, notes text
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  return query
  select r.id, r.receipt_number, a.student_name, r.amount_iqd,
         r.payment_method, r.received_at, r.payer_name, r.notes
    from public.institute_receipts r
    join public.institute_memberships m on m.id = r.membership_id
    join public.institute_applications a on a.id = m.application_id
   order by r.received_at desc, r.id desc
   limit greatest(1,least(coalesce(p_limit,200),500));
end;
$function$;

create or replace function public.institute_list_manager_payroll_v2(p_limit integer default 300)
returns table (
  period_id uuid, employee_id uuid, employee_name text, job_title text,
  default_salary_iqd integer, pay_month date, salary_due_iqd integer,
  paid_iqd bigint, remaining_iqd bigint, is_active boolean
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  return query
  select p.id, e.id, e.full_name, e.job_title, e.default_monthly_salary_iqd,
         p.pay_month, p.salary_due_iqd,
         coalesce(sum(pp.amount_iqd),0)::bigint,
         greatest(0,p.salary_due_iqd-coalesce(sum(pp.amount_iqd),0))::bigint,
         e.is_active
    from public.institute_payroll_periods p
    join public.institute_employees e on e.id = p.employee_id
    left join public.institute_payroll_payments pp on pp.payroll_period_id = p.id
   group by p.id,e.id,e.full_name,e.job_title,e.default_monthly_salary_iqd,p.pay_month,p.salary_due_iqd,e.is_active
   order by p.pay_month desc,e.full_name
   limit greatest(1,least(coalesce(p_limit,300),500));
end;
$function$;

revoke all on function public.institute_list_manager_receipts_v2(integer) from public, anon;
revoke all on function public.institute_list_manager_payroll_v2(integer) from public, anon;
grant execute on function public.institute_list_manager_receipts_v2(integer) to authenticated;
grant execute on function public.institute_list_manager_payroll_v2(integer) to authenticated;

commit;

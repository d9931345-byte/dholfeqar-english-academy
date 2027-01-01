-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Atomic payout, expense and payroll payment workflows.
-- Depends on institute-finance-review.sql and public.is_institute_admin().
-- All functions are SECURITY INVOKER and rely on manager-only RLS.
-- Mastercard verification here is a manager attestation after checking the
-- external reference; no payment-gateway integration is provided.

create or replace function public.institute_pay_teacher(
  p_teacher_id uuid,
  p_amount_iqd integer,
  p_payment_method text,
  p_external_reference text default null,
  p_notes text default null,
  p_mastercard_verified boolean default false
)
returns table (payout_id uuid, allocated_iqd integer)
language plpgsql
security invoker
set search_path = ''
as $func$
declare
  v_actor uuid := (select auth.uid());
  v_payout_id uuid;
  v_remaining integer;
  v_available integer;
  v_allocation integer;
  v_total integer := 0;
  v_account_balance bigint;
  v_earning record;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may pay teachers' using errcode='42501';
  end if;
  if p_teacher_id is null or p_amount_iqd is null or p_amount_iqd <= 0 then
    raise exception 'Teacher and positive payment amount are required';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash','mastercard') then
    raise exception 'Unsupported payment method';
  end if;
  if p_payment_method = 'mastercard' then
    if nullif(btrim(coalesce(p_external_reference,'')), '') is null
       or p_mastercard_verified is distinct from true then
      raise exception 'Mastercard payout requires a reference and manager verification';
    end if;
  elsif p_mastercard_verified then
    raise exception 'Mastercard verification flag is only valid for Mastercard payments';
  end if;

  perform 1 from public.institute_teachers t where t.id=p_teacher_id for update;
  if not found then raise exception 'Teacher not found'; end if;

  select coalesce(sum(e.teacher_earning_iqd),0)
       - coalesce((
          select sum(pa.allocated_iqd)
            from public.institute_teacher_payout_allocations pa
            join public.institute_teacher_earnings pe on pe.id=pa.earning_id
           where pe.teacher_id=p_teacher_id
         ),0)
    into v_available
    from public.institute_teacher_earnings e
   where e.teacher_id=p_teacher_id;

  if p_amount_iqd > v_available then
    raise exception 'Payout exceeds the teacher unpaid earned balance (% IQD)', v_available;
  end if;

  perform pg_advisory_xact_lock(hashtext('geel_future_institute_share_spend'));

  select coalesce(sum(case when direction in ('in','reversal_in') then amount_iqd
                           when direction in ('out','reversal_out') then -amount_iqd
                           else 0 end),0)
    into v_account_balance
    from public.institute_cash_ledger
   where account=p_payment_method;
  if p_amount_iqd>v_account_balance then
    raise exception 'Insufficient % account balance (% IQD)',p_payment_method,greatest(v_account_balance,0);
  end if;

  insert into public.institute_teacher_payouts (
    teacher_id, amount_iqd, payment_method, paid_by,
    external_reference, notes
  ) values (
    p_teacher_id, p_amount_iqd, p_payment_method, v_actor,
    nullif(btrim(p_external_reference), ''), nullif(btrim(p_notes), '')
  ) returning id into v_payout_id;

  v_remaining := p_amount_iqd;
  for v_earning in
    select e.id,
           e.teacher_earning_iqd
             - coalesce((select sum(pa.allocated_iqd)
                           from public.institute_teacher_payout_allocations pa
                          where pa.earning_id=e.id),0) as unpaid_iqd
      from public.institute_teacher_earnings e
     where e.teacher_id=p_teacher_id
     order by e.earned_at, e.id
     for update
  loop
    exit when v_remaining=0;
    if v_earning.unpaid_iqd <= 0 then continue; end if;
    v_allocation := least(v_remaining, v_earning.unpaid_iqd);
    insert into public.institute_teacher_payout_allocations(payout_id,earning_id,allocated_iqd)
    values(v_payout_id,v_earning.id,v_allocation);
    v_remaining := v_remaining-v_allocation;
    v_total := v_total+v_allocation;
  end loop;

  if v_remaining <> 0 or v_total <> p_amount_iqd then
    raise exception 'Teacher payout allocation did not reconcile';
  end if;

  insert into public.institute_cash_ledger(
    account,direction,amount_iqd,source_type,source_id,recorded_by,description
  ) values (
    p_payment_method,'out',p_amount_iqd,'teacher_payout',v_payout_id,v_actor,
    'Teacher payout for teacher '||p_teacher_id::text
  );

  insert into public.institute_finance_audit_log(actor_id,action,entity_type,entity_id,details)
  values(v_actor,'teacher_payout_posted','teacher_payout',v_payout_id,
    jsonb_build_object('teacher_id',p_teacher_id,'amount_iqd',p_amount_iqd,
      'payment_method',p_payment_method,'allocated_iqd',v_total,
      'mastercard_verified_by_manager',(p_payment_method='mastercard' and p_mastercard_verified)));

  return query select v_payout_id,v_total;
end;
$func$;

revoke all on function public.institute_pay_teacher(uuid,integer,text,text,text,boolean) from public,anon;
grant execute on function public.institute_pay_teacher(uuid,integer,text,text,text,boolean) to authenticated;


create or replace function public.institute_post_expense(
  p_category text,
  p_description text,
  p_amount_iqd integer,
  p_payment_method text,
  p_external_reference text default null,
  p_attachment_path text default null,
  p_mastercard_verified boolean default false
)
returns table (expense_id uuid, institute_share_available_iqd integer)
language plpgsql
security invoker
set search_path = ''
as $func$
declare
  v_actor uuid := (select auth.uid());
  v_expense_id uuid;
  v_institute_earned bigint;
  v_institute_spent bigint;
  v_available bigint;
  v_account_balance bigint;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may post expenses' using errcode='42501';
  end if;
  if p_category is null or p_category not in
    ('gas','electricity','generator','maintenance','water','cleaning','internet','stationery','purchases','other') then
    raise exception 'Unsupported expense category; use payroll workflow for salaries';
  end if;
  if p_description is null or char_length(btrim(p_description)) not between 2 and 1000 then
    raise exception 'Expense description must be 2 to 1000 characters';
  end if;
  if p_amount_iqd is null or p_amount_iqd<=0 then
    raise exception 'Expense amount must be positive';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash','mastercard') then
    raise exception 'Unsupported payment method';
  end if;
  if p_payment_method='mastercard' then
    if nullif(btrim(coalesce(p_external_reference,'')), '') is null
       or p_mastercard_verified is distinct from true then
      raise exception 'Mastercard expense requires a reference and manager verification';
    end if;
  elsif p_mastercard_verified then
    raise exception 'Mastercard verification flag is only valid for Mastercard payments';
  end if;

  -- Serialize all spending against the institute 40% entitlement.
  perform pg_advisory_xact_lock(hashtext('geel_future_institute_share_spend'));

  select coalesce(sum(ie.institute_share_iqd),0)
    into v_institute_earned
    from public.institute_teacher_earnings ie;

  select
    coalesce((select sum(ex.amount_iqd) from public.institute_expenses ex),0)
    + coalesce((select sum(pp.amount_iqd) from public.institute_payroll_payments pp),0)
    into v_institute_spent;

  v_available := v_institute_earned-v_institute_spent;
  if p_amount_iqd > v_available then
    raise exception 'Expense exceeds available institute 40%% share (% IQD)', greatest(v_available,0);
  end if;

  select coalesce(sum(case when direction in ('in','reversal_in') then amount_iqd
                           when direction in ('out','reversal_out') then -amount_iqd
                           else 0 end),0)
    into v_account_balance
    from public.institute_cash_ledger
   where account=p_payment_method;
  if p_amount_iqd>v_account_balance then
    raise exception 'Insufficient % account balance (% IQD)',p_payment_method,greatest(v_account_balance,0);
  end if;

  insert into public.institute_expenses(
    category,description,amount_iqd,payment_method,spent_by,
    external_reference,attachment_path
  ) values (
    p_category,btrim(p_description),p_amount_iqd,p_payment_method,v_actor,
    nullif(btrim(p_external_reference),''),nullif(btrim(p_attachment_path),'')
  ) returning id into v_expense_id;

  insert into public.institute_cash_ledger(
    account,direction,amount_iqd,source_type,source_id,recorded_by,description
  ) values(p_payment_method,'out',p_amount_iqd,'expense',v_expense_id,v_actor,btrim(p_description));

  insert into public.institute_finance_audit_log(actor_id,action,entity_type,entity_id,details)
  values(v_actor,'institute_expense_posted','expense',v_expense_id,
    jsonb_build_object('category',p_category,'amount_iqd',p_amount_iqd,
      'payment_method',p_payment_method,'mastercard_verified_by_manager',
      (p_payment_method='mastercard' and p_mastercard_verified)));

  return query select v_expense_id,(v_available-p_amount_iqd)::integer;
end;
$func$;

revoke all on function public.institute_post_expense(text,text,integer,text,text,text,boolean) from public,anon;
grant execute on function public.institute_post_expense(text,text,integer,text,text,text,boolean) to authenticated;


create or replace function public.institute_payroll_employee(
  p_payroll_period_id uuid,
  p_amount_iqd integer,
  p_payment_method text,
  p_external_reference text default null,
  p_notes text default null,
  p_mastercard_verified boolean default false
)
returns table (payroll_payment_id uuid, remaining_salary_iqd integer)
language plpgsql
security invoker
set search_path = ''
as $func$
declare
  v_actor uuid := (select auth.uid());
  v_period public.institute_payroll_periods%rowtype;
  v_payment_id uuid;
  v_paid bigint;
  v_institute_earned bigint;
  v_institute_spent bigint;
  v_available bigint;
  v_account_balance bigint;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may pay employee salaries' using errcode='42501';
  end if;
  if p_payroll_period_id is null or p_amount_iqd is null or p_amount_iqd<=0 then
    raise exception 'Payroll period and positive payment amount are required';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash','mastercard') then
    raise exception 'Unsupported payment method';
  end if;
  if p_payment_method='mastercard' then
    if nullif(btrim(coalesce(p_external_reference,'')), '') is null
       or p_mastercard_verified is distinct from true then
      raise exception 'Mastercard payroll payment requires a reference and manager verification';
    end if;
  elsif p_mastercard_verified then
    raise exception 'Mastercard verification flag is only valid for Mastercard payments';
  end if;

  perform pg_advisory_xact_lock(hashtext('geel_future_institute_share_spend'));

  select * into v_period
    from public.institute_payroll_periods
   where id=p_payroll_period_id
   for update;
  if not found then raise exception 'Payroll period not found'; end if;

  select coalesce(sum(amount_iqd),0)
    into v_paid
    from public.institute_payroll_payments
   where payroll_period_id=p_payroll_period_id;
  if v_paid+p_amount_iqd>v_period.salary_due_iqd then
    raise exception 'Payroll payment exceeds remaining salary (% IQD)',
      (v_period.salary_due_iqd-v_paid);
  end if;

  select coalesce(sum(ie.institute_share_iqd),0)
    into v_institute_earned
    from public.institute_teacher_earnings ie;
  select
    coalesce((select sum(ex.amount_iqd) from public.institute_expenses ex),0)
    + coalesce((select sum(pp.amount_iqd) from public.institute_payroll_payments pp),0)
    into v_institute_spent;
  v_available := v_institute_earned-v_institute_spent;
  if p_amount_iqd>v_available then
    raise exception 'Salary payment exceeds available institute 40%% share (% IQD)', greatest(v_available,0);
  end if;

  select coalesce(sum(case when direction in ('in','reversal_in') then amount_iqd
                           when direction in ('out','reversal_out') then -amount_iqd
                           else 0 end),0)
    into v_account_balance
    from public.institute_cash_ledger
   where account=p_payment_method;
  if p_amount_iqd>v_account_balance then
    raise exception 'Insufficient % account balance (% IQD)',p_payment_method,greatest(v_account_balance,0);
  end if;

  insert into public.institute_payroll_payments(
    payroll_period_id,amount_iqd,payment_method,paid_by,external_reference,notes
  ) values (
    p_payroll_period_id,p_amount_iqd,p_payment_method,v_actor,
    nullif(btrim(p_external_reference),''),nullif(btrim(p_notes),'')
  ) returning id into v_payment_id;

  insert into public.institute_cash_ledger(
    account,direction,amount_iqd,source_type,source_id,recorded_by,description
  ) values(p_payment_method,'out',p_amount_iqd,'payroll_payment',v_payment_id,v_actor,
    'Employee payroll payment for period '||v_period.pay_month::text);

  insert into public.institute_finance_audit_log(actor_id,action,entity_type,entity_id,details)
  values(v_actor,'employee_payroll_paid','payroll_payment',v_payment_id,
    jsonb_build_object('payroll_period_id',p_payroll_period_id,
      'amount_iqd',p_amount_iqd,'payment_method',p_payment_method,
      'mastercard_verified_by_manager',(p_payment_method='mastercard' and p_mastercard_verified)));

  return query select v_payment_id,(v_period.salary_due_iqd-v_paid-p_amount_iqd)::integer;
end;
$func$;

revoke all on function public.institute_payroll_employee(uuid,integer,text,text,text,boolean) from public,anon;
grant execute on function public.institute_payroll_employee(uuid,integer,text,text,text,boolean) to authenticated;

-- REVIEW / TEST GATES:
-- 1. Teacher payout cannot exceed unpaid 60% earnings and allocates oldest earnings first.
-- 2. Payout is serialized by teacher row lock; concurrent payouts cannot overpay.
-- 3. Expenses and payroll together cannot exceed accrued institute 40% share.
-- 4. Payroll payments cannot exceed the frozen payroll period salary.
-- 5. Salary expenses must use payroll workflow; category 'salaries' is rejected here
--    to prevent counting the same salary both as expense and payroll payment.
-- 6. Mastercard flows require a nonblank reference and explicit manager verification.
-- 7. Each successful operation creates exactly one cash-ledger entry and audit row.
-- 8. Any failure rolls back the business record, allocations, ledger and audit row.
-- 9. No SQL in this file has been executed on production.

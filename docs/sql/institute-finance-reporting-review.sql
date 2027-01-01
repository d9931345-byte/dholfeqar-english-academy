-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Manager financial reporting views for GEEL AL-MUSTAQBAL INSTITUTE.
-- Depends on institute-finance-review.sql and its manager-only RLS policies.
-- PostgreSQL 15+ is required for security_invoker views.
--
-- These views aggregate each financial stream independently before joining,
-- preventing row multiplication between receipts, allocations, payouts and expenses.
-- Cash/settlement balances are deliberately separate from institute net share.
-- Opening balances are not included because no verified opening-balance entry
-- workflow exists yet.

begin;

create or replace view public.institute_finance_dashboard_v
with (security_invoker = true)
as
with
receipt_totals as (
  select
    coalesce(sum(r.amount_iqd), 0)::bigint as receipts_iqd,
    count(*)::bigint as receipt_count
  from public.institute_receipts r
),
allocation_totals as (
  select coalesce(sum(ra.allocated_iqd), 0)::bigint as allocated_iqd
  from public.institute_receipt_allocations ra
),
student_due as (
  select coalesce(sum(greatest(fi.fee_iqd - coalesce(a.allocated_iqd, 0), 0)), 0)::bigint
      as student_unpaid_iqd
  from public.institute_student_monthly_fee_items fi
  left join (
    select fee_item_id, sum(allocated_iqd)::bigint as allocated_iqd
    from public.institute_receipt_allocations
    group by fee_item_id
  ) a on a.fee_item_id = fi.id
),
teacher_due as (
  select
    coalesce(sum(e.teacher_earning_iqd), 0)::bigint as teacher_earned_iqd,
    coalesce(sum(e.teacher_earning_iqd - coalesce(p.paid_iqd, 0)), 0)::bigint
      as teacher_unpaid_iqd
  from public.institute_teacher_earnings e
  left join (
    select earning_id, sum(allocated_iqd)::bigint as paid_iqd
    from public.institute_teacher_payout_allocations
    group by earning_id
  ) p on p.earning_id = e.id
),
institute_share as (
  select coalesce(sum(institute_share_iqd), 0)::bigint as institute_share_iqd
  from public.institute_teacher_earnings
),
expense_totals as (
  select coalesce(sum(amount_iqd), 0)::bigint as expenses_iqd
  from public.institute_expenses
),
payroll_totals as (
  select coalesce(sum(amount_iqd), 0)::bigint as payroll_paid_iqd
  from public.institute_payroll_payments
),
cash_balances as (
  select
    coalesce(sum(amount_iqd) filter (
      where account = 'cash' and direction in ('in','reversal_in')
    ), 0)
    - coalesce(sum(amount_iqd) filter (
      where account = 'cash' and direction in ('out','reversal_out')
    ), 0) as cash_balance_iqd,
    coalesce(sum(amount_iqd) filter (
      where account = 'mastercard' and direction in ('in','reversal_in')
    ), 0)
    - coalesce(sum(amount_iqd) filter (
      where account = 'mastercard' and direction in ('out','reversal_out')
    ), 0) as mastercard_balance_iqd
  from public.institute_cash_ledger
)
select
  rt.receipts_iqd,
  rt.receipt_count,
  at.allocated_iqd,
  greatest(rt.receipts_iqd - at.allocated_iqd, 0)::bigint as receipt_credit_unapplied_iqd,
  sd.student_unpaid_iqd,
  td.teacher_earned_iqd,
  td.teacher_unpaid_iqd,
  ish.institute_share_iqd,
  et.expenses_iqd,
  pt.payroll_paid_iqd,
  (ish.institute_share_iqd - et.expenses_iqd - pt.payroll_paid_iqd)::bigint
    as institute_net_share_iqd,
  cb.cash_balance_iqd::bigint,
  cb.mastercard_balance_iqd::bigint,
  (cb.cash_balance_iqd + cb.mastercard_balance_iqd)::bigint as total_cash_and_card_balance_iqd
from receipt_totals rt
cross join allocation_totals at
cross join student_due sd
cross join teacher_due td
cross join institute_share ish
cross join expense_totals et
cross join payroll_totals pt
cross join cash_balances cb;

create or replace view public.institute_finance_monthly_v
with (security_invoker = true)
as
with
receipt_month as (
  select date_trunc('month', received_at)::date as month,
         sum(amount_iqd)::bigint as receipts_iqd,
         count(*)::bigint as receipt_count
  from public.institute_receipts
  group by 1
),
earning_month as (
  select date_trunc('month', earned_at)::date as month,
         sum(gross_allocated_iqd)::bigint as allocated_iqd,
         sum(teacher_earning_iqd)::bigint as teacher_share_iqd,
         sum(institute_share_iqd)::bigint as institute_share_iqd
  from public.institute_teacher_earnings
  group by 1
),
expense_month as (
  select date_trunc('month', spent_at)::date as month,
         sum(amount_iqd)::bigint as expenses_iqd
  from public.institute_expenses
  group by 1
),
payroll_month as (
  select date_trunc('month', paid_at)::date as month,
         sum(amount_iqd)::bigint as payroll_paid_iqd
  from public.institute_payroll_payments
  group by 1
),
cash_month as (
  select date_trunc('month', occurred_at)::date as month,
         coalesce(sum(amount_iqd) filter (where direction in ('in','reversal_in')), 0)::bigint
           as ledger_in_iqd,
         coalesce(sum(amount_iqd) filter (where direction in ('out','reversal_out')), 0)::bigint
           as ledger_out_iqd
  from public.institute_cash_ledger
  group by 1
),
months as (
  select month from receipt_month
  union select month from earning_month
  union select month from expense_month
  union select month from payroll_month
  union select month from cash_month
)
select
  m.month,
  coalesce(r.receipts_iqd, 0)::bigint as receipts_iqd,
  coalesce(r.receipt_count, 0)::bigint as receipt_count,
  coalesce(e.allocated_iqd, 0)::bigint as allocated_iqd,
  coalesce(e.teacher_share_iqd, 0)::bigint as teacher_share_iqd,
  coalesce(e.institute_share_iqd, 0)::bigint as institute_share_iqd,
  coalesce(x.expenses_iqd, 0)::bigint as expenses_iqd,
  coalesce(p.payroll_paid_iqd, 0)::bigint as payroll_paid_iqd,
  (coalesce(e.institute_share_iqd,0) - coalesce(x.expenses_iqd,0)
    - coalesce(p.payroll_paid_iqd,0))::bigint as institute_net_share_iqd,
  coalesce(c.ledger_in_iqd, 0)::bigint as ledger_in_iqd,
  coalesce(c.ledger_out_iqd, 0)::bigint as ledger_out_iqd
from months m
left join receipt_month r using (month)
left join earning_month e using (month)
left join expense_month x using (month)
left join payroll_month p using (month)
left join cash_month c using (month);

create or replace view public.institute_student_balance_v
with (security_invoker = true)
as
select
  mf.membership_id,
  mf.id as monthly_fee_id,
  mf.fee_month,
  mf.total_due_iqd::bigint as total_due_iqd,
  coalesce(sum(fi.fee_iqd), 0)::bigint as itemized_due_iqd,
  coalesce(sum(coalesce(a.allocated_iqd, 0)), 0)::bigint as paid_iqd,
  greatest(coalesce(sum(fi.fee_iqd - coalesce(a.allocated_iqd, 0)), 0), 0)::bigint
    as remaining_due_iqd
from public.institute_student_monthly_fees mf
left join public.institute_student_monthly_fee_items fi
  on fi.monthly_fee_id = mf.id
left join (
  select fee_item_id, sum(allocated_iqd)::bigint as allocated_iqd
  from public.institute_receipt_allocations
  group by fee_item_id
) a on a.fee_item_id = fi.id
group by mf.membership_id, mf.id, mf.fee_month, mf.total_due_iqd;

create or replace view public.institute_teacher_balance_v
with (security_invoker = true)
as
select
  e.teacher_id,
  sum(e.teacher_earning_iqd)::bigint as earned_iqd,
  sum(coalesce(p.paid_iqd, 0))::bigint as paid_iqd,
  sum(e.teacher_earning_iqd - coalesce(p.paid_iqd, 0))::bigint as remaining_iqd
from public.institute_teacher_earnings e
left join (
  select earning_id, sum(allocated_iqd)::bigint as paid_iqd
  from public.institute_teacher_payout_allocations
  group by earning_id
) p on p.earning_id = e.id
group by e.teacher_id;

-- Explicit Data API grants are required on projects where automatic exposure
-- of newly created public objects is disabled. RLS on every source table
-- remains the actual row-level authorization boundary.
revoke all on public.institute_finance_dashboard_v,
              public.institute_finance_monthly_v,
              public.institute_student_balance_v,
              public.institute_teacher_balance_v
from public, anon, authenticated;

grant select on public.institute_finance_dashboard_v,
                public.institute_finance_monthly_v,
                public.institute_student_balance_v,
                public.institute_teacher_balance_v
to authenticated;

commit;

-- REVIEW / TEST GATES — NOT EXECUTED:
-- 1. Confirm PostgreSQL 15+; otherwise do not expose these views via public.
-- 2. Confirm authenticated manager can read each view.
-- 3. Confirm non-manager authenticated user and anon cannot read any rows.
-- 4. Confirm each source table has enabled RLS and manager-only SELECT policy.
-- 5. Reconcile receipts = allocated receipts + unapplied receipt credit.
-- 6. Reconcile each earning: teacher share + institute share = gross allocation.
-- 7. Reconcile teacher remaining = earnings - payout allocations.
-- 8. Reconcile student remaining = fee items - receipt allocations, never negative.
-- 9. Reconcile institute net share = institute share - expenses - payroll paid.
-- 10. Reconcile cash and Mastercard separately from institute net share.
-- 11. Check month boundaries/time zone policy: timestamps currently use the
--     database session's time zone when truncated to month.
-- 12. Opening balances are intentionally excluded until an audited opening
--     balance workflow is designed and approved.

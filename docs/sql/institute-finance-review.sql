-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Financial foundation for GEEL AL-MUSTAQBAL INSTITUTE.
-- Depends on institute_memberships, institute_student_subjects,
-- institute_subjects, institute_teachers and public.is_institute_admin().
-- No academy tables or profiles.role are changed.
--
-- Important: this file defines tables and least-privilege manager policies only.
-- Posting workflows (receipt + allocations + earnings + ledger) must be added
-- as atomic, audited RPCs before any live financial entry is accepted.

begin;

create table if not exists public.institute_fee_rules (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.institute_subjects(id) on delete restrict,
  monthly_fee_iqd integer not null default 200000 check (monthly_fee_iqd > 0),
  valid_from date not null,
  valid_to date,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to > valid_from)
);
create index if not exists institute_fee_rules_subject_dates_idx
  on public.institute_fee_rules(subject_id, valid_from desc);

-- One-time registration deposit per membership. It is a first payment
-- toward the student's existing tuition balance, never an extra fee.
create table if not exists public.institute_student_fee_terms (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null unique references public.institute_memberships(id) on delete restrict,
  registration_deposit_iqd integer not null default 100000 check (registration_deposit_iqd >= 0),
  effective_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.institute_student_monthly_fees (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  fee_month date not null,
  currency text not null default 'IQD' check (currency = 'IQD'),
  total_due_iqd integer not null check (total_due_iqd >= 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (membership_id, fee_month),
  check (extract(day from fee_month) = 1)
);

-- Snapshot the subject, teacher and price for the month. Later teacher/price
-- changes must not rewrite already issued monthly fee items.
create table if not exists public.institute_student_monthly_fee_items (
  id uuid primary key default gen_random_uuid(),
  monthly_fee_id uuid not null references public.institute_student_monthly_fees(id) on delete restrict,
  student_subject_id uuid not null references public.institute_student_subjects(id) on delete restrict,
  subject_id uuid not null references public.institute_subjects(id) on delete restrict,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  fee_iqd integer not null check (fee_iqd > 0),
  created_at timestamptz not null default now(),
  unique (monthly_fee_id, student_subject_id)
);

create table if not exists public.institute_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number bigint generated always as identity unique,
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  amount_iqd integer not null check (amount_iqd > 0),
  idempotency_key uuid not null unique,
  payment_method text not null check (payment_method in ('cash','mastercard')),
  received_at timestamptz not null default now(),
  received_by uuid not null references auth.users(id) on delete restrict,
  external_reference text,
  payer_name text,
  notes text,
  created_at timestamptz not null default now(),
  check (payment_method <> 'mastercard' or nullif(btrim(external_reference), '') is not null)
);
create index if not exists institute_receipts_member_date_idx
  on public.institute_receipts(membership_id, received_at desc);

-- A receipt can be split over several of that student's monthly fee items.
-- Sum of allocations must equal the receipt amount; enforced by posting RPC.
create table if not exists public.institute_receipt_allocations (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.institute_receipts(id) on delete restrict,
  fee_item_id uuid not null references public.institute_student_monthly_fee_items(id) on delete restrict,
  allocated_iqd integer not null check (allocated_iqd > 0),
  created_at timestamptz not null default now(),
  unique (receipt_id, fee_item_id)
);
create index if not exists institute_receipt_allocations_fee_item_idx
  on public.institute_receipt_allocations(fee_item_id);

-- Earnings are snapshots generated only from actually received allocations.
-- Student credit ledger for overpayments or amounts not yet assigned
-- to a monthly fee item. Positive entries add credit; negative entries consume
-- credit. The balance is the sum of entries and is never silently overwritten.
create table if not exists public.institute_student_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  receipt_id uuid references public.institute_receipts(id) on delete restrict,
  amount_iqd integer not null check (amount_iqd <> 0),
  entry_type text not null check (entry_type in ('unapplied_payment','credit_applied','manager_adjustment','reversal')),
  description text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index if not exists institute_student_credit_member_date_idx
  on public.institute_student_credit_ledger(membership_id, created_at desc);

create table if not exists public.institute_teacher_earnings (
  id uuid primary key default gen_random_uuid(),
  receipt_allocation_id uuid not null unique references public.institute_receipt_allocations(id) on delete restrict,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  gross_allocated_iqd integer not null check (gross_allocated_iqd > 0),
  teacher_share_percent numeric(5,2) not null default 60.00
    check (teacher_share_percent = 60.00),
  teacher_earning_iqd integer not null check (teacher_earning_iqd >= 0),
  institute_share_iqd integer not null check (institute_share_iqd >= 0),
  earned_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (teacher_earning_iqd + institute_share_iqd = gross_allocated_iqd)
);
create index if not exists institute_teacher_earnings_teacher_date_idx
  on public.institute_teacher_earnings(teacher_id, earned_at desc);

create table if not exists public.institute_teacher_payouts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  amount_iqd integer not null check (amount_iqd > 0),
  payment_method text not null check (payment_method in ('cash','mastercard')),
  paid_at timestamptz not null default now(),
  paid_by uuid not null references auth.users(id) on delete restrict,
  external_reference text,
  notes text,
  created_at timestamptz not null default now(),
  check (payment_method <> 'mastercard' or nullif(btrim(external_reference), '') is not null)
);
create table if not exists public.institute_teacher_payout_allocations (
  id uuid primary key default gen_random_uuid(),
  payout_id uuid not null references public.institute_teacher_payouts(id) on delete restrict,
  earning_id uuid not null references public.institute_teacher_earnings(id) on delete restrict,
  allocated_iqd integer not null check (allocated_iqd > 0),
  created_at timestamptz not null default now(),
  unique (payout_id, earning_id)
);

create table if not exists public.institute_employees (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 160),
  job_title text not null,
  default_monthly_salary_iqd integer not null default 250000 check (default_monthly_salary_iqd >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Frozen monthly salary entitlement; changing employee default never rewrites it.
create table if not exists public.institute_payroll_periods (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.institute_employees(id) on delete restrict,
  pay_month date not null,
  salary_due_iqd integer not null check (salary_due_iqd >= 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (employee_id, pay_month),
  check (extract(day from pay_month) = 1)
);

create table if not exists public.institute_payroll_payments (
  id uuid primary key default gen_random_uuid(),
  payroll_period_id uuid not null references public.institute_payroll_periods(id) on delete restrict,
  amount_iqd integer not null check (amount_iqd > 0),
  payment_method text not null check (payment_method in ('cash','mastercard')),
  paid_at timestamptz not null default now(),
  paid_by uuid not null references auth.users(id) on delete restrict,
  external_reference text,
  notes text,
  created_at timestamptz not null default now(),
  check (payment_method <> 'mastercard' or nullif(btrim(external_reference), '') is not null)
);

create table if not exists public.institute_expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in
    ('salaries','gas','electricity','generator','maintenance','water','cleaning','internet','stationery','purchases','other')),
  description text not null check (char_length(btrim(description)) between 2 and 1000),
  amount_iqd integer not null check (amount_iqd > 0),
  payment_method text not null check (payment_method in ('cash','mastercard')),
  spent_at timestamptz not null default now(),
  spent_by uuid not null references auth.users(id) on delete restrict,
  external_reference text,
  attachment_path text,
  created_at timestamptz not null default now(),
  check (payment_method <> 'mastercard' or nullif(btrim(external_reference), '') is not null)
);

-- One central ledger, with separate cash and Mastercard clearing balances.
-- Every posted receipt/expense/payout/payroll payment creates exactly one
-- corresponding ledger row through a transaction-safe posting RPC.
create table if not exists public.institute_cash_ledger (
  id uuid primary key default gen_random_uuid(),
  account text not null check (account in ('cash','mastercard')),
  direction text not null check (direction in ('in','out','reversal_in','reversal_out')),
  amount_iqd integer not null check (amount_iqd > 0),
  source_type text not null check (source_type in
    ('receipt','expense','teacher_payout','payroll_payment','adjustment')),
  source_id uuid not null,
  occurred_at timestamptz not null default now(),
  recorded_by uuid not null references auth.users(id) on delete restrict,
  description text,
  created_at timestamptz not null default now(),
  unique (source_type, source_id)
);
create index if not exists institute_cash_ledger_date_idx
  on public.institute_cash_ledger(occurred_at desc, id);

-- Append-only correction trail. Corrections reference the original event;
-- original receipt/expense/payout rows are never silently edited or deleted.
create table if not exists public.institute_financial_adjustments (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in
    ('receipt','expense','teacher_payout','payroll_payment','ledger_entry')),
  target_id uuid not null,
  adjustment_type text not null check (adjustment_type in ('reversal','correction')),
  amount_iqd integer not null check (amount_iqd > 0),
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.institute_finance_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

-- RLS: manager-only access at this stage. Teacher/student/guardian policies
-- must be added after identity links are verified and tested.
do $rls$
declare
  t text;
begin
  foreach t in array array[
    'institute_fee_rules',
    'institute_student_fee_terms',
    'institute_student_monthly_fees',
    'institute_student_monthly_fee_items',
    'institute_receipts',
    'institute_receipt_allocations',
    'institute_student_credit_ledger',
    'institute_teacher_earnings',
    'institute_teacher_payouts',
    'institute_teacher_payout_allocations',
    'institute_employees',
    'institute_payroll_periods',
    'institute_payroll_payments',
    'institute_expenses',
    'institute_cash_ledger',
    'institute_financial_adjustments',
    'institute_finance_audit_log'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select public.is_institute_admin()))',
      t || '_manager_select', t
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select public.is_institute_admin()))',
      t || '_manager_insert', t
    );
  end loop;
end
$rls$;

-- Fee rules, student fee terms and employee master data are configuration, so manager updates
-- are allowed; delete remains revoked. Historical fee snapshots/payments stay immutable.
grant update on public.institute_fee_rules, public.institute_student_fee_terms, public.institute_employees to authenticated;
create policy institute_fee_rules_manager_update on public.institute_fee_rules
  for update to authenticated
  using ((select public.is_institute_admin()))
  with check ((select public.is_institute_admin()));
create policy institute_student_fee_terms_manager_update on public.institute_student_fee_terms
  for update to authenticated
  using ((select public.is_institute_admin()))
  with check ((select public.is_institute_admin()));
create policy institute_employees_manager_update on public.institute_employees
  for update to authenticated
  using ((select public.is_institute_admin()))
  with check ((select public.is_institute_admin()));

commit;

-- REQUIRED BEFORE LIVE USE:
-- 1. Add atomic SECURITY INVOKER RPCs (or trusted Edge Functions) for fee
--    generation, receipt posting, expense posting, teacher payout, payroll
--    payment and reversals. Do not let the browser insert partial multi-table
--    financial events. Validate the manager identity inside every RPC.
-- 2. Receipt posting must lock the relevant fee items, reject over-allocation,
--    ensure allocations belong to the receipt student, ensure SUM(allocations)
--    equals receipt.amount_iqd, and create teacher earnings + ledger entry
--    in the same transaction.
-- 3. The one-time registration deposit is part of the student's existing
--    tuition balance, not an additional charge. It is not repeated monthly.
--    Its payment must be allocated to fee items like any other installment.
-- 4. Installment amounts are completely flexible: each receipt may be any
--    positive IQD amount (e.g. 100000 one month and 150000 the next). Never
--    require a fixed installment size or force equal monthly payments.
-- 5. Allocate each receipt by default to the oldest unpaid fee items first
--    (FIFO), splitting across items/months as necessary. The manager may
--    override the allocation with an explicit audited item breakdown.
--    Any amount left after all currently due fee items are paid is stored as
--    student credit in institute_student_credit_ledger and applied to future
--    dues. Never discard or silently absorb an overpayment. Persist every
--    amount and ensure allocations plus new credit equal the receipt amount.
-- 6. For each allocation, calculate 60% teacher share and 40% institute share
--    using deterministic integer rounding; store both shares so totals reconcile.
-- 7. Do not treat a Mastercard payment as received until the manager verifies
--    its external reference. No gateway/API integration is implied by this schema.
-- 8. Expenses and payroll are charged only to the institute's 40% share;
--    teacher 60% earnings are not reduced by institute operating costs.
-- 9. Teacher payout allocations must not exceed unpaid teacher earnings;
--    payroll payments must not exceed frozen payroll due.
-- 10. Ledger source uniqueness, reversal entries and audit rows must be tested
--    under concurrent requests before production.
-- 11. Add separate RLS policies for teacher earnings (own teacher only),
--    student receipts/fees (own student only), and verified guardian reads
--    (linked children only). Until then, these tables remain manager-only.
-- 12. Never delete posted financial events. Correct through reversal/adjustment
--     records and corresponding ledger entries.

-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- First atomic financial posting RPC for GEEL AL-MUSTAQBAL INSTITUTE.
-- Depends on the tables in institute-finance-review.sql and the academic
-- organization tables. Uses SECURITY INVOKER and manager-only RLS.
--
-- This RPC records one receipt, allocates it FIFO to the student's oldest
-- unpaid fee items, creates 60/40 earnings snapshots, stores any overpayment
-- as student credit, posts one cash-ledger entry, and writes an audit event.
-- All statements run in the caller's single PostgreSQL transaction.

create or replace function public.institute_post_student_receipt(
  p_membership_id uuid,
  p_amount_iqd integer,
  p_payment_method text,
  p_idempotency_key uuid,
  p_external_reference text default null,
  p_payer_name text default null,
  p_notes text default null,
  p_mastercard_verified boolean default false
)
returns table (
  receipt_id uuid,
  receipt_number bigint,
  allocated_iqd integer,
  credit_added_iqd integer
)
language plpgsql
security invoker
set search_path = ''
as $func$
declare
  v_actor uuid := (select auth.uid());
  v_membership public.institute_memberships%rowtype;
  v_receipt_id uuid;
  v_receipt_number bigint;
  v_existing public.institute_receipts%rowtype;
  v_existing_allocated integer;
  v_existing_credit integer;
  v_remaining integer;
  v_open_balance integer;
  v_allocation integer;
  v_teacher_share integer;
  v_institute_share integer;
  v_allocated_total integer := 0;
  v_credit integer := 0;
  v_item record;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may post a student receipt'
      using errcode = '42501';
  end if;

  if p_membership_id is null then
    raise exception 'Student membership is required';
  end if;
  if p_amount_iqd is null or p_amount_iqd <= 0 then
    raise exception 'Receipt amount must be a positive IQD integer';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'mastercard') then
    raise exception 'Unsupported payment method';
  end if;
  if p_payment_method = 'mastercard' then
    if nullif(btrim(coalesce(p_external_reference, '')), '') is null
       or p_mastercard_verified is distinct from true then
      raise exception 'Mastercard receipt requires a reference and manager verification'
        using errcode = '22023';
    end if;
  elsif p_mastercard_verified then
    raise exception 'Mastercard verification flag is only valid for Mastercard payments';
  end if;
  if p_idempotency_key is null then
    raise exception 'A receipt request key is required';
  end if;

  -- Serialize every use of the same idempotency key across all students.
  -- The membership row lock below protects FIFO allocation, but by itself it
  -- cannot prevent two requests reusing one key against different memberships.
  -- This transaction-scoped key lock makes the lookup-and-insert sequence atomic
  -- for retries; a waiter sees the committed original row before proceeding.
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  -- A retry after a timeout returns the original posted receipt rather than
  -- creating a second financial event. Reusing the key with changed payload
  -- is rejected.
  select * into v_existing
    from public.institute_receipts
   where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.membership_id <> p_membership_id
       or v_existing.amount_iqd <> p_amount_iqd
       or v_existing.payment_method <> p_payment_method
       or coalesce(v_existing.external_reference,'') <>
          coalesce(nullif(btrim(p_external_reference),''),'')
       or coalesce(v_existing.payer_name,'') <>
          coalesce(nullif(btrim(p_payer_name),''),'')
       or coalesce(v_existing.notes,'') <>
          coalesce(nullif(btrim(p_notes),''),'') then
      raise exception 'Receipt request key was already used with different details'
        using errcode = '22023';
    end if;
    select coalesce(sum(allocated_iqd),0)::integer
      into v_existing_allocated
      from public.institute_receipt_allocations
     where receipt_id = v_existing.id;
    select coalesce(sum(amount_iqd),0)::integer
      into v_existing_credit
      from public.institute_student_credit_ledger
     where receipt_id = v_existing.id
       and entry_type = 'unapplied_payment';
    return query select v_existing.id, v_existing.receipt_number,
      v_existing_allocated, v_existing_credit;
    return;
  end if;
  -- Serialize all receipts for this student. This prevents two concurrent
  -- payments from allocating against the same remaining fee balance.
  select *
    into v_membership
    from public.institute_memberships
   where id = p_membership_id
     and membership_type = 'student'
     and status = 'approved'
   for update;
  if not found then
    raise exception 'Approved institute student membership not found';
  end if;

  insert into public.institute_receipts (
    membership_id, amount_iqd, idempotency_key, payment_method, received_by,
    external_reference, payer_name, notes
  ) values (
    p_membership_id, p_amount_iqd, p_idempotency_key, p_payment_method, v_actor,
    nullif(btrim(p_external_reference), ''),
    nullif(btrim(p_payer_name), ''),
    nullif(btrim(p_notes), '')
  )
  returning id, institute_receipts.receipt_number
       into v_receipt_id, v_receipt_number;

  v_remaining := p_amount_iqd;

  -- FIFO: oldest month first, then stable item creation/id order.
  -- Lock each fee item while calculating its still-unpaid balance.
  for v_item in
    select fi.id as fee_item_id,
           fi.teacher_id,
           fi.fee_iqd,
           mf.fee_month,
           greatest(
             fi.fee_iqd - coalesce((
               select sum(ra.allocated_iqd)
                 from public.institute_receipt_allocations ra
                where ra.fee_item_id = fi.id
             ), 0),
             0
           )::integer as unpaid_iqd
      from public.institute_student_monthly_fee_items fi
      join public.institute_student_monthly_fees mf
        on mf.id = fi.monthly_fee_id
     where mf.membership_id = p_membership_id
       and fi.fee_iqd > coalesce((
         select sum(ra.allocated_iqd)
           from public.institute_receipt_allocations ra
          where ra.fee_item_id = fi.id
       ), 0)
     order by mf.fee_month, fi.created_at, fi.id
     for update of fi
  loop
    exit when v_remaining = 0;
    v_open_balance := v_item.unpaid_iqd;
    if v_open_balance <= 0 then
      continue;
    end if;

    v_allocation := least(v_remaining, v_open_balance);
    insert into public.institute_receipt_allocations (
      receipt_id, fee_item_id, allocated_iqd
    ) values (
      v_receipt_id, v_item.fee_item_id, v_allocation
    );

    -- Deterministic whole-dinar rounding; the institute receives the
    -- remainder so the two shares always reconcile exactly.
    v_teacher_share := round(v_allocation::numeric * 0.60)::integer;
    v_institute_share := v_allocation - v_teacher_share;

    insert into public.institute_teacher_earnings (
      receipt_allocation_id, teacher_id, gross_allocated_iqd,
      teacher_share_percent, teacher_earning_iqd, institute_share_iqd
    )
    select ra.id, v_item.teacher_id, v_allocation,
           60.00, v_teacher_share, v_institute_share
      from public.institute_receipt_allocations ra
     where ra.receipt_id = v_receipt_id
       and ra.fee_item_id = v_item.fee_item_id;

    v_remaining := v_remaining - v_allocation;
    v_allocated_total := v_allocated_total + v_allocation;
  end loop;

  -- Any amount not yet matched to issued fee items remains the student's
  -- credit; it is never discarded. A separate future RPC must apply existing
  -- credit to newly issued dues with a matching credit/fee audit trail.
  if v_remaining > 0 then
    insert into public.institute_student_credit_ledger (
      membership_id, receipt_id, amount_iqd, entry_type, description, created_by
    ) values (
      p_membership_id, v_receipt_id, v_remaining,
      'unapplied_payment',
      'Receipt overpayment retained as student credit',
      v_actor
    );
    v_credit := v_remaining;
  end if;

  insert into public.institute_cash_ledger (
    account, direction, amount_iqd, source_type, source_id,
    recorded_by, description
  ) values (
    p_payment_method, 'in', p_amount_iqd, 'receipt', v_receipt_id,
    v_actor, 'Student receipt #' || v_receipt_number::text
  );

  insert into public.institute_finance_audit_log (
    actor_id, action, entity_type, entity_id, details
  ) values (
    v_actor,
    'student_receipt_posted',
    'receipt',
    v_receipt_id,
    jsonb_build_object(
      'membership_id', p_membership_id,
      'amount_iqd', p_amount_iqd,
      'payment_method', p_payment_method,
      'external_reference', nullif(btrim(p_external_reference), ''),
      'mastercard_verified_by_manager', (p_payment_method = 'mastercard' and p_mastercard_verified),
      'allocated_iqd', v_allocated_total,
      'credit_added_iqd', v_credit,
      'allocation_order', 'FIFO by fee_month, created_at, id',
      'teacher_share_rounding', 'round(allocation * 0.60); institute gets remainder'
    )
  );

  return query
    select v_receipt_id, v_receipt_number, v_allocated_total, v_credit;
end;
$func$;

revoke all on function public.institute_post_student_receipt(
  uuid, integer, text, uuid, text, text, text, boolean
) from public, anon;
grant execute on function public.institute_post_student_receipt(
  uuid, integer, text, uuid, text, text, text, boolean
) to authenticated;

-- REVIEW / TEST GATES BEFORE LIVE USE:
-- 1. Apply all prerequisite table definitions in an isolated test database.
-- 2. Verify the function owner/role has no unintended bypass-RLS privileges;
--    the function is SECURITY INVOKER and relies on manager policies.
-- 3. Test unauthenticated, ordinary authenticated, and institute-manager calls.
-- 4. Test cash and manager-verified Mastercard; reject blank reference and
--    unverified Mastercard.
-- 5. Test partial receipt, multi-month FIFO, exact settlement, and overpayment.
-- 6. Test two concurrent receipts for the same membership; no fee item may be
--    over-allocated and both receipt/ledger/audit sets must reconcile.
-- 7. Test rollback by forcing an earnings/ledger/audit insert failure; no
--    partial receipt or allocation may remain.
-- 8. Verify sum(allocations) + credit_added = receipt.amount_iqd and
--    teacher_earning + institute_share = each allocation.
-- 9. Credit application to future dues, expense posting, teacher payouts,
--    payroll, reversals and manual allocation overrides are NOT implemented
--    by this first RPC and must be built and tested separately.
-- 10. No production SQL has been executed by this review file.

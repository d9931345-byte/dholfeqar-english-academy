-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Monthly fee generation and automatic application of student credit.
-- Depends on institute-finance-review.sql, institute-academic-organization-review.sql,
-- public.is_institute_admin(), and institute_post_student_receipt().
-- SECURITY INVOKER: every table operation remains subject to manager RLS.
--
-- Creates one immutable monthly fee snapshot from the student's active
-- subject/teacher assignments and the fee rules effective on the first day
-- of the requested month. Then applies available receipt-origin credit FIFO
-- to the new fee items, creating receipt allocations and teacher earnings.
-- A single membership row lock serializes fee generation and credit use.

create or replace function public.institute_generate_monthly_fee(
  p_membership_id uuid,
  p_fee_month date
)
returns table (
  monthly_fee_id uuid,
  total_due_iqd integer,
  credit_applied_iqd integer,
  remaining_due_iqd integer
)
language plpgsql
security invoker
set search_path = ''
as $func$
declare
  v_actor uuid := (select auth.uid());
  v_membership public.institute_memberships%rowtype;
  v_month date;
  v_fee_id uuid;
  v_total integer := 0;
  v_credit_applied integer := 0;
  v_item record;
  v_rule_count integer;
  v_fee integer;
  v_credit record;
  v_credit_remaining integer;
  v_allocation integer;
  v_teacher_share integer;
  v_institute_share integer;
  v_allocation_id uuid;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may generate monthly fees'
      using errcode = '42501';
  end if;
  if p_membership_id is null or p_fee_month is null then
    raise exception 'Student membership and fee month are required';
  end if;
  v_month := date_trunc('month', p_fee_month::timestamp)::date;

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

  if exists (
    select 1 from public.institute_student_monthly_fees mf
     where mf.membership_id = p_membership_id
       and mf.fee_month = v_month
  ) then
    raise exception 'Monthly fee already exists for this student and month';
  end if;

  if not exists (
    select 1 from public.institute_student_subjects ss
     where ss.membership_id = p_membership_id
       and ss.status = 'active'
       and ss.valid_to is null
  ) then
    raise exception 'Student has no active subject assignments';
  end if;

  -- Every active subject must have exactly one fee rule effective on month start.
  if exists (
    select 1
      from public.institute_student_subjects ss
      join public.institute_subjects s on s.id = ss.subject_id
     where ss.membership_id = p_membership_id
       and ss.status = 'active'
       and ss.valid_to is null
       and (
         select count(*)
           from public.institute_fee_rules fr
          where fr.subject_id = ss.subject_id
            and fr.valid_from <= v_month
            and (fr.valid_to is null or v_month < fr.valid_to)
       ) <> 1
  ) then
    raise exception 'Each active subject must have exactly one effective fee rule for this month';
  end if;

  select coalesce(sum(fr.monthly_fee_iqd), 0)::integer
    into v_total
    from public.institute_student_subjects ss
    join public.institute_fee_rules fr
      on fr.subject_id = ss.subject_id
     and fr.valid_from <= v_month
     and (fr.valid_to is null or v_month < fr.valid_to)
   where ss.membership_id = p_membership_id
     and ss.status = 'active'
     and ss.valid_to is null;

  if v_total <= 0 then
    raise exception 'Monthly fee total must be positive';
  end if;

  insert into public.institute_student_monthly_fees (
    membership_id, fee_month, total_due_iqd, created_by
  ) values (
    p_membership_id, v_month, v_total, v_actor
  ) returning id into v_fee_id;

  -- Freeze active subject, teacher and price for this month.
  insert into public.institute_student_monthly_fee_items (
    monthly_fee_id, student_subject_id, subject_id, teacher_id, fee_iqd
  )
  select v_fee_id, ss.id, ss.subject_id, ss.teacher_id, fr.monthly_fee_iqd
    from public.institute_student_subjects ss
    join public.institute_fee_rules fr
      on fr.subject_id = ss.subject_id
     and fr.valid_from <= v_month
     and (fr.valid_to is null or v_month < fr.valid_to)
   where ss.membership_id = p_membership_id
     and ss.status = 'active'
     and ss.valid_to is null
   order by ss.created_at, ss.id;

  -- Apply only positive credit originating from an actual posted receipt.
  -- Net credit per source receipt is positive ledger entries plus subsequent
  -- negative credit_applied entries. Manager adjustments are not auto-applied.
  for v_credit in
    select cl.receipt_id,
           sum(cl.amount_iqd)::integer as available_iqd
      from public.institute_student_credit_ledger cl
     where cl.membership_id = p_membership_id
       and cl.receipt_id is not null
     group by cl.receipt_id
    having sum(cl.amount_iqd) > 0
     order by min(cl.created_at), cl.receipt_id
  loop
    exit when v_credit_applied >= v_total;
    v_credit_remaining := v_credit.available_iqd;

    for v_item in
      select fi.id as fee_item_id,
             fi.teacher_id,
             fi.fee_iqd,
             greatest(
               fi.fee_iqd - coalesce((
                 select sum(ra.allocated_iqd)
                   from public.institute_receipt_allocations ra
                  where ra.fee_item_id = fi.id
               ), 0),
               0
             )::integer as unpaid_iqd
        from public.institute_student_monthly_fee_items fi
       where fi.monthly_fee_id = v_fee_id
       order by fi.created_at, fi.id
       for update
    loop
      exit when v_credit_remaining = 0 or v_credit_applied >= v_total;
      if v_item.unpaid_iqd <= 0 then
        continue;
      end if;

      v_allocation := least(
        v_credit_remaining,
        v_item.unpaid_iqd,
        v_total - v_credit_applied
      );

      insert into public.institute_receipt_allocations (
        receipt_id, fee_item_id, allocated_iqd
      ) values (
        v_credit.receipt_id, v_item.fee_item_id, v_allocation
      ) returning id into v_allocation_id;

      v_teacher_share := round(v_allocation::numeric * 0.60)::integer;
      v_institute_share := v_allocation - v_teacher_share;

      insert into public.institute_teacher_earnings (
        receipt_allocation_id, teacher_id, gross_allocated_iqd,
        teacher_share_percent, teacher_earning_iqd, institute_share_iqd
      ) values (
        v_allocation_id, v_item.teacher_id, v_allocation,
        60.00, v_teacher_share, v_institute_share
      );

      v_credit_remaining := v_credit_remaining - v_allocation;
      v_credit_applied := v_credit_applied + v_allocation;
    end loop;

    if v_credit_remaining < v_credit.available_iqd then
      insert into public.institute_student_credit_ledger (
        membership_id, receipt_id, amount_iqd, entry_type, description, created_by
      ) values (
        p_membership_id, v_credit.receipt_id, -(v_credit.available_iqd - v_credit_remaining),
        'credit_applied',
        'Existing student credit applied to monthly fee ' || v_month::text,
        v_actor
      );
    end if;
  end loop;

  insert into public.institute_finance_audit_log (
    actor_id, action, entity_type, entity_id, details
  ) values (
    v_actor,
    'monthly_fee_generated',
    'monthly_fee',
    v_fee_id,
    jsonb_build_object(
      'membership_id', p_membership_id,
      'fee_month', v_month,
      'total_due_iqd', v_total,
      'credit_applied_iqd', v_credit_applied,
      'remaining_due_iqd', v_total - v_credit_applied,
      'credit_order', 'oldest receipt credit first',
      'allocation_order', 'stable monthly fee item creation order'
    )
  );

  return query
    select v_fee_id, v_total, v_credit_applied, v_total - v_credit_applied;
end;
$func$;

revoke all on function public.institute_generate_monthly_fee(uuid, date)
  from public, anon;
grant execute on function public.institute_generate_monthly_fee(uuid, date)
  to authenticated;

-- REVIEW / TEST GATES BEFORE LIVE USE:
-- 1. Exactly one fee rule per active subject must be effective on month start.
--    Missing or overlapping rules cause a full rollback.
-- 2. Existing fee snapshots must remain unchanged if prices or teachers change.
-- 3. A second generation attempt for the same membership/month must fail.
-- 4. A student with no active subject assignment must be rejected.
-- 5. Receipt-origin credit is applied oldest source receipt first and never
--    exceeds the fee item balance; non-receipt manager adjustments are excluded.
-- 6. Every credit application creates matching receipt allocation, teacher
--    earnings and a negative credit-ledger entry in the same transaction.
-- 7. Validate sum(receipt allocations per item) <= fee_iqd and net credit
--    per source receipt never becomes negative.
-- 8. Concurrent generation/receipt posting for the same membership must
--    serialize on the membership row; all credit writers must use that lock.
-- 9. Verify RLS for anon, normal authenticated and institute manager.
-- 10. No SQL in this file has been executed on production.

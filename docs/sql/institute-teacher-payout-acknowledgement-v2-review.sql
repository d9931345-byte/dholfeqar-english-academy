-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Two-stage teacher payout acknowledgement: draft voucher -> signed receipt -> posted payout.
-- Depends on the canonical finance tables in institute-finance-review.sql.
begin;

create table if not exists public.institute_teacher_payout_vouchers (
  id uuid primary key default gen_random_uuid(),
  voucher_number bigint generated always as identity unique,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  amount_iqd integer not null check (amount_iqd > 0),
  payment_method text not null check (payment_method in ('cash','mastercard')),
  external_reference text,
  notes text,
  status text not null default 'awaiting_teacher_signature'
    check (status in ('awaiting_teacher_signature','paid_acknowledged','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  cancelled_by uuid references auth.users(id) on delete restrict,
  cancelled_at timestamptz,
  cancellation_reason text,
  teacher_receipt_date timestamptz,
  signature_confirmed_by uuid references auth.users(id) on delete restrict,
  signature_confirmed_at timestamptz,
  payout_id uuid unique references public.institute_teacher_payouts(id) on delete restrict,
  check (payment_method <> 'mastercard' or nullif(btrim(external_reference),'') is not null),
  check (
    (status = 'awaiting_teacher_signature' and cancelled_at is null and payout_id is null and signature_confirmed_at is null)
    or (status = 'cancelled' and cancelled_at is not null and payout_id is null)
    or (status = 'paid_acknowledged' and payout_id is not null and teacher_receipt_date is not null and signature_confirmed_at is not null)
  )
);

alter table public.institute_teacher_payouts
  add column if not exists voucher_id uuid unique
  references public.institute_teacher_payout_vouchers(id) on delete restrict;

alter table public.institute_teacher_payout_vouchers enable row level security;
revoke all on public.institute_teacher_payout_vouchers from public, anon, authenticated;
grant select on public.institute_teacher_payout_vouchers to authenticated;
drop policy if exists institute_teacher_payout_vouchers_manager_select
  on public.institute_teacher_payout_vouchers;
create policy institute_teacher_payout_vouchers_manager_select
  on public.institute_teacher_payout_vouchers
  for select to authenticated
  using ((select public.is_institute_admin()));

create or replace function public.institute_prepare_teacher_payout_v2(
  p_teacher_id uuid,
  p_amount_iqd integer,
  p_payment_method text,
  p_external_reference text default null,
  p_notes text default null,
  p_mastercard_verified boolean default false
)
returns table (voucher_id uuid, voucher_number bigint, status text)
language plpgsql security definer set search_path = ''
as $function$
declare
  v_id uuid;
  v_number bigint;
  v_unpaid bigint;
  v_balance bigint;
begin
  if (select auth.uid()) is null or not (select public.is_institute_admin()) then
    raise exception 'Manager only' using errcode = '42501';
  end if;
  if p_teacher_id is null or p_amount_iqd is null or p_amount_iqd <= 0 then
    raise exception 'Teacher and positive amount are required' using errcode = '22023';
  end if;
  if p_payment_method not in ('cash','mastercard') then
    raise exception 'Unsupported payment method' using errcode = '22023';
  end if;
  if p_payment_method = 'mastercard' and (
    nullif(btrim(coalesce(p_external_reference,'')),'') is null
    or p_mastercard_verified is distinct from true
  ) then
    raise exception 'Verified Mastercard reference is required' using errcode = '22023';
  end if;
  if p_payment_method = 'cash' and p_mastercard_verified then
    raise exception 'Mastercard verification is not valid for cash' using errcode = '22023';
  end if;

  perform 1 from public.institute_teachers t
   where t.id = p_teacher_id and t.is_active
   for update;
  if not found then raise exception 'Active teacher not found'; end if;

  select coalesce(sum(e.teacher_earning_iqd - coalesce(a.paid_iqd,0)),0)
    into v_unpaid
    from public.institute_teacher_earnings e
    left join lateral (
      select sum(pa.allocated_iqd)::bigint as paid_iqd
        from public.institute_teacher_payout_allocations pa
       where pa.earning_id = e.id
    ) a on true
   where e.teacher_id = p_teacher_id;
  if p_amount_iqd > v_unpaid then
    raise exception 'Payout exceeds teacher unpaid earnings' using errcode = '22023';
  end if;

  -- Share the exact transaction lock used by expense/payroll and legacy payout writers.
  -- This serializes the account-balance check against every existing outflow path.
  perform pg_advisory_xact_lock(hashtext('geel_future_institute_share_spend'));

  select coalesce(sum(
    case when l.direction in ('in','reversal_in') then l.amount_iqd
         else -l.amount_iqd end
  ),0)
    into v_balance
    from public.institute_cash_ledger l
   where l.account = p_payment_method;
  if p_amount_iqd > v_balance then
    raise exception 'Insufficient available account balance' using errcode = '22023';
  end if;

  insert into public.institute_teacher_payout_vouchers(
    teacher_id, amount_iqd, payment_method, external_reference, notes, created_by
  ) values (
    p_teacher_id, p_amount_iqd, p_payment_method,
    nullif(btrim(p_external_reference),''), nullif(btrim(p_notes),''), (select auth.uid())
  ) returning id, institute_teacher_payout_vouchers.voucher_number
    into v_id, v_number;

  insert into public.institute_finance_audit_log(actor_id,action,entity_type,entity_id,details)
  values ((select auth.uid()),'teacher_payout_voucher_prepared','teacher_payout_voucher',v_id,
    jsonb_build_object('voucher_number',v_number,'teacher_id',p_teacher_id,
      'amount_iqd',p_amount_iqd,'payment_method',p_payment_method));

  return query select v_id,v_number,'awaiting_teacher_signature'::text;
end;
$function$;

create or replace function public.institute_cancel_teacher_payout_voucher_v2(
  p_voucher_id uuid,
  p_reason text
)
returns void
language plpgsql security definer set search_path = ''
as $function$
declare v public.institute_teacher_payout_vouchers%rowtype;
begin
  if (select auth.uid()) is null or not (select public.is_institute_admin()) then
    raise exception 'Manager only' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason,''))) < 5 then
    raise exception 'Cancellation reason is required' using errcode = '22023';
  end if;
  select * into v from public.institute_teacher_payout_vouchers
   where id = p_voucher_id for update;
  if not found then raise exception 'Voucher not found'; end if;
  if v.status <> 'awaiting_teacher_signature' then
    raise exception 'Only an unsigned pending voucher can be cancelled';
  end if;
  update public.institute_teacher_payout_vouchers
     set status='cancelled',cancelled_by=(select auth.uid()),
         cancelled_at=now(),cancellation_reason=btrim(p_reason)
   where id=p_voucher_id;
  insert into public.institute_finance_audit_log(actor_id,action,entity_type,entity_id,details)
  values ((select auth.uid()),'teacher_payout_voucher_cancelled','teacher_payout_voucher',p_voucher_id,
    jsonb_build_object('voucher_number',v.voucher_number,'reason',btrim(p_reason)));
end;
$function$;

create or replace function public.institute_confirm_teacher_payout_v2(
  p_voucher_id uuid,
  p_teacher_receipt_date timestamptz,
  p_teacher_signed boolean
)
returns table (payout_id uuid, voucher_number bigint, allocated_iqd integer, status text)
language plpgsql security definer set search_path = ''
as $function$
declare
  v public.institute_teacher_payout_vouchers%rowtype;
  v_payout_id uuid;
  v_remaining integer;
  v_alloc integer;
  v_available bigint;
  v_balance bigint;
  e record;
begin
  if (select auth.uid()) is null or not (select public.is_institute_admin()) then
    raise exception 'Manager only' using errcode = '42501';
  end if;
  if p_teacher_signed is distinct from true then
    raise exception 'Teacher signature must be physically obtained before confirmation' using errcode = '22023';
  end if;
  if p_teacher_receipt_date is null or p_teacher_receipt_date > now() + interval '5 minutes' then
    raise exception 'Valid actual teacher receipt date is required' using errcode = '22023';
  end if;

  select * into v from public.institute_teacher_payout_vouchers
   where id=p_voucher_id for update;
  if not found then raise exception 'Voucher not found'; end if;
  if v.status='paid_acknowledged' and v.payout_id is not null then
    return query select v.payout_id,v.voucher_number,v.amount_iqd,'paid_acknowledged'::text;
    return;
  end if;
  if v.status <> 'awaiting_teacher_signature' then
    raise exception 'Voucher is not awaiting signature';
  end if;

  perform 1 from public.institute_teachers t
   where t.id=v.teacher_id and t.is_active for update;
  if not found then raise exception 'Active teacher not found'; end if;

  -- Lock the teacher's earnings before computing the remaining amount.
  perform 1 from public.institute_teacher_earnings e
   where e.teacher_id=v.teacher_id order by e.earned_at,e.id for update;

  select coalesce(sum(e.teacher_earning_iqd - coalesce(a.paid_iqd,0)),0)
    into v_available
    from public.institute_teacher_earnings e
    left join lateral (
      select sum(pa.allocated_iqd)::bigint as paid_iqd
        from public.institute_teacher_payout_allocations pa
       where pa.earning_id=e.id
    ) a on true
   where e.teacher_id=v.teacher_id;
  if v.amount_iqd > v_available then
    raise exception 'Teacher unpaid earnings changed; prepare a new voucher' using errcode='22023';
  end if;

  -- Share the exact transaction lock used by expense/payroll and legacy payout writers.
  -- This serializes the account-balance check against every existing outflow path.
  perform pg_advisory_xact_lock(hashtext('geel_future_institute_share_spend'));

  select coalesce(sum(case when l.direction in ('in','reversal_in')
                           then l.amount_iqd else -l.amount_iqd end),0)
    into v_balance
    from public.institute_cash_ledger l
   where l.account=v.payment_method;
  if v.amount_iqd > v_balance then
    raise exception 'Available payment account balance changed; voucher cannot be confirmed' using errcode='22023';
  end if;

  insert into public.institute_teacher_payouts(
    teacher_id,amount_iqd,payment_method,paid_at,paid_by,external_reference,notes,voucher_id
  ) values (
    v.teacher_id,v.amount_iqd,v.payment_method,p_teacher_receipt_date,
    (select auth.uid()),v.external_reference,v.notes,v.id
  ) returning id into v_payout_id;

  v_remaining := v.amount_iqd;
  for e in
    select x.id,x.teacher_earning_iqd - coalesce(a.paid_iqd,0) as unpaid_iqd
      from public.institute_teacher_earnings x
      left join lateral (
        select sum(pa.allocated_iqd)::bigint as paid_iqd
          from public.institute_teacher_payout_allocations pa
         where pa.earning_id=x.id
      ) a on true
     where x.teacher_id=v.teacher_id
       and x.teacher_earning_iqd > coalesce(a.paid_iqd,0)
     order by x.earned_at,x.id
     for update of x
  loop
    exit when v_remaining=0;
    v_alloc := least(v_remaining,e.unpaid_iqd::integer);
    insert into public.institute_teacher_payout_allocations(payout_id,earning_id,allocated_iqd)
    values(v_payout_id,e.id,v_alloc);
    v_remaining := v_remaining-v_alloc;
  end loop;
  if v_remaining <> 0 then
    raise exception 'Could not allocate the full payout; transaction rolled back';
  end if;

  insert into public.institute_cash_ledger(
    account,direction,amount_iqd,source_type,source_id,occurred_at,recorded_by,description
  ) values (
    v.payment_method,'out',v.amount_iqd,'teacher_payout',v_payout_id,
    p_teacher_receipt_date,(select auth.uid()),
    'Teacher payout voucher #'||v.voucher_number
  );

  update public.institute_teacher_payout_vouchers
     set status='paid_acknowledged',teacher_receipt_date=p_teacher_receipt_date,
         signature_confirmed_by=(select auth.uid()),signature_confirmed_at=now(),
         payout_id=v_payout_id
   where id=v.id;

  insert into public.institute_finance_audit_log(actor_id,action,entity_type,entity_id,details)
  values ((select auth.uid()),'teacher_payout_signed_and_posted','teacher_payout_voucher',v.id,
    jsonb_build_object('voucher_number',v.voucher_number,'payout_id',v_payout_id,
      'teacher_receipt_date',p_teacher_receipt_date,'amount_iqd',v.amount_iqd));

  return query select v_payout_id,v.voucher_number,v.amount_iqd,'paid_acknowledged'::text;
end;
$function$;


create or replace function public.institute_list_manager_teacher_payout_vouchers_v2(
  p_status text default 'awaiting_teacher_signature',
  p_limit integer default 100
)
returns table (
  voucher_id uuid, voucher_number bigint, teacher_id uuid, teacher_name text,
  amount_iqd integer, payment_method text, external_reference text, notes text,
  status text, created_at timestamptz, teacher_receipt_date timestamptz,
  payout_id uuid
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not (select public.is_institute_admin()) then
    raise exception 'Manager only' using errcode = '42501';
  end if;
  if p_status not in ('awaiting_teacher_signature','paid_acknowledged','cancelled','all') then
    raise exception 'Unsupported voucher status' using errcode = '22023';
  end if;
  return query
  select v.id,v.voucher_number,v.teacher_id,t.full_name,v.amount_iqd,
         v.payment_method,v.external_reference,v.notes,v.status,v.created_at,
         v.teacher_receipt_date,v.payout_id
    from public.institute_teacher_payout_vouchers v
    join public.institute_teachers t on t.id=v.teacher_id
   where p_status='all' or v.status=p_status
   order by v.created_at desc,v.id desc
   limit greatest(1,least(coalesce(p_limit,100),300));
end;
$function$;
revoke all on function public.institute_list_manager_teacher_payout_vouchers_v2(text,integer) from public,anon;
grant execute on function public.institute_list_manager_teacher_payout_vouchers_v2(text,integer) to authenticated;

revoke all on function public.institute_prepare_teacher_payout_v2(uuid,integer,text,text,text,boolean) from public,anon;
revoke all on function public.institute_cancel_teacher_payout_voucher_v2(uuid,text) from public,anon;
revoke all on function public.institute_confirm_teacher_payout_v2(uuid,timestamptz,boolean) from public,anon;
grant execute on function public.institute_prepare_teacher_payout_v2(uuid,integer,text,text,text,boolean) to authenticated;
grant execute on function public.institute_cancel_teacher_payout_voucher_v2(uuid,text) to authenticated;
grant execute on function public.institute_confirm_teacher_payout_v2(uuid,timestamptz,boolean) to authenticated;

commit;

-- REVIEW BLOCKERS / TESTS (deferred):
-- 1. Verify canonical table/column definitions, particularly teacher account and ledger balance semantics.
-- 2. Both prepare and confirm acquire the same transaction advisory lock used by
--    institute_pay_teacher, institute_post_expense, and institute_payroll_employee:
--    hashtext('geel_future_institute_share_spend'). Consolidated migration must
--    preserve this exact lock key in every account-balance/outflow writer.
-- 3. Ensure payout history read RPC returns only confirmed payouts (all rows in payouts are confirmed).
-- 4. Verify the unique voucher_id alteration and existing payout compatibility.
-- 5. Test manager-only access, unsigned rejection, idempotent retry, concurrent payout/expense contention,
--    stale earnings, stale account balance, cancel/confirm races, and exact ledger/allocations reconciliation.
-- 6. Verify the shared lock is retained in every consolidated outflow/reversal RPC;
--    any new writer that bypasses it invalidates account-balance concurrency safety.
-- 7. No production execution is authorized by this review artifact.

-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Guardian finance read models: current verified links only.
-- Depends on institute finance tables, canonical memberships, and
-- institute_guardian_student_links. No direct table grants are added.

begin;

create or replace function public.institute_list_guardian_fee_summary_v2(
  p_student_membership_id uuid
)
returns table (
  fee_month date,
  total_due_iqd bigint,
  paid_iqd bigint,
  remaining_due_iqd bigint,
  available_credit_iqd bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1
      from public.institute_guardian_student_links gl
      join public.institute_memberships gm
        on gm.id = gl.guardian_membership_id
     where gl.student_membership_id = p_student_membership_id
       and gl.status = 'verified' and gl.valid_to is null
       and gm.user_id = v_actor
       and gm.membership_type = 'guardian'
       and gm.status = 'approved'
  ) then
    raise exception 'Verified guardian access required' using errcode = '42501';
  end if;

  return query
  select mf.fee_month,
         mf.total_due_iqd::bigint,
         coalesce(sum(ra.allocated_iqd),0)::bigint,
         greatest(mf.total_due_iqd - coalesce(sum(ra.allocated_iqd),0),0)::bigint,
         (select coalesce(sum(cl.amount_iqd),0)::bigint
            from public.institute_student_credit_ledger cl
           where cl.membership_id = p_student_membership_id)
    from public.institute_student_monthly_fees mf
    left join public.institute_student_monthly_fee_items fi
      on fi.monthly_fee_id = mf.id
    left join public.institute_receipt_allocations ra
      on ra.fee_item_id = fi.id
   where mf.membership_id = p_student_membership_id
   group by mf.id, mf.fee_month, mf.total_due_iqd
   order by mf.fee_month desc;
end;
$function$;

create or replace function public.institute_list_guardian_receipts_v2(
  p_student_membership_id uuid,
  p_limit integer default 50
)
returns table (
  receipt_number bigint,
  amount_iqd integer,
  payment_method text,
  received_at timestamptz,
  external_reference text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Limit must be between 1 and 100' using errcode = '22023';
  end if;
  if not exists (
    select 1
      from public.institute_guardian_student_links gl
      join public.institute_memberships gm
        on gm.id = gl.guardian_membership_id
     where gl.student_membership_id = p_student_membership_id
       and gl.status = 'verified' and gl.valid_to is null
       and gm.user_id = v_actor
       and gm.membership_type = 'guardian'
       and gm.status = 'approved'
  ) then
    raise exception 'Verified guardian access required' using errcode = '42501';
  end if;

  return query
  select r.receipt_number, r.amount_iqd, r.payment_method,
         r.received_at, r.external_reference
    from public.institute_receipts r
   where r.membership_id = p_student_membership_id
   order by r.received_at desc, r.receipt_number desc
   limit p_limit;
end;
$function$;

revoke all on function public.institute_list_guardian_fee_summary_v2(uuid)
  from public, anon;
grant execute on function public.institute_list_guardian_fee_summary_v2(uuid)
  to authenticated;
revoke all on function public.institute_list_guardian_receipts_v2(uuid,integer)
  from public, anon;
grant execute on function public.institute_list_guardian_receipts_v2(uuid,integer)
  to authenticated;

-- These RPCs expose only fee totals and receipt details for the selected child.
-- They do not expose teacher earnings, institute cash balances, expenses,
-- payroll, or financial audit events. Test verified-link revocation and
-- cross-child isolation before any production release.

rollback;

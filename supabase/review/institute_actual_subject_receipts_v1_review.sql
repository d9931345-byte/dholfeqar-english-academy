-- REVIEW ONLY. Do not apply to production until the consolidated migration and ACL review is approved.
-- Actual student receipts and per-subject/teacher allocation. No seed or test amounts.

begin;

create table if not exists public.institute_fee_items (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id),
  subject_id uuid not null references public.institute_subjects(id),
  teacher_id uuid not null references public.institute_teachers(id),
  academic_year text not null,
  fee_month date not null,
  unit_fee_iqd integer not null default 200000 check (unit_fee_iqd > 0),
  billed_iqd integer not null check (billed_iqd > 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (membership_id, subject_id, teacher_id, fee_month)
);

create table if not exists public.institute_actual_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number bigint generated always as identity unique,
  membership_id uuid not null references public.institute_memberships(id),
  amount_iqd integer not null check (amount_iqd > 0),
  payment_method text not null check (payment_method in ('cash','mastercard')),
  external_reference text,
  idempotency_key uuid not null,
  request_fingerprint text not null,
  payer_name text,
  notes text,
  received_at timestamptz not null default now(),
  received_by uuid not null references auth.users(id),
  mastercard_verified boolean not null default false,
  created_at timestamptz not null default now(),
  unique (membership_id, idempotency_key),
  check ((payment_method = 'cash' and external_reference is null and mastercard_verified = false)
      or (payment_method = 'mastercard' and length(trim(coalesce(external_reference,''))) > 0 and mastercard_verified = true))
);

create table if not exists public.institute_receipt_allocations (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.institute_actual_receipts(id),
  fee_item_id uuid not null references public.institute_fee_items(id),
  allocated_iqd integer not null check (allocated_iqd > 0),
  teacher_share_iqd integer not null check (teacher_share_iqd >= 0),
  institute_share_iqd integer not null check (institute_share_iqd >= 0),
  created_at timestamptz not null default now(),
  unique (receipt_id, fee_item_id),
  check (teacher_share_iqd + institute_share_iqd = allocated_iqd)
);

create index if not exists institute_fee_items_membership_month_idx
  on public.institute_fee_items (membership_id, fee_month);
create index if not exists institute_fee_items_teacher_month_idx
  on public.institute_fee_items (teacher_id, fee_month);
create index if not exists institute_receipts_membership_received_idx
  on public.institute_actual_receipts (membership_id, received_at desc);
create index if not exists institute_receipt_allocations_fee_idx
  on public.institute_receipt_allocations (fee_item_id);

alter table public.institute_fee_items enable row level security;
alter table public.institute_actual_receipts enable row level security;
alter table public.institute_receipt_allocations enable row level security;

drop policy if exists institute_fee_items_manager_read on public.institute_fee_items;
create policy institute_fee_items_manager_read on public.institute_fee_items
  for select to authenticated using ((select public.is_institute_admin()));
drop policy if exists institute_receipts_manager_read on public.institute_actual_receipts;
create policy institute_receipts_manager_read on public.institute_actual_receipts
  for select to authenticated using ((select public.is_institute_admin()));
drop policy if exists institute_allocations_manager_read on public.institute_receipt_allocations;
create policy institute_allocations_manager_read on public.institute_receipt_allocations
  for select to authenticated using ((select public.is_institute_admin()));

revoke all on public.institute_fee_items from anon, authenticated;
revoke all on public.institute_actual_receipts from anon, authenticated;
revoke all on public.institute_receipt_allocations from anon, authenticated;
grant select on public.institute_fee_items to authenticated;
grant select on public.institute_actual_receipts to authenticated;
grant select on public.institute_receipt_allocations to authenticated;

create or replace function public.institute_issue_monthly_subject_fees_v1(
  p_membership_id uuid,
  p_fee_month date,
  p_unit_fee_iqd integer default 200000
) returns table (fee_item_id uuid, subject_name text, teacher_name text, billed_iqd integer)
language plpgsql security definer set search_path = ''
as $$
declare
  v_membership public.institute_memberships%rowtype;
  v_count integer;
begin
  if (select auth.uid()) is null or not (select public.is_institute_admin()) then
    raise exception 'Manager permission required' using errcode='42501';
  end if;
  if p_fee_month is null or extract(day from p_fee_month) <> 1 or p_unit_fee_iqd <= 0 then
    raise exception 'A valid month and positive subject fee are required';
  end if;
  select * into v_membership from public.institute_memberships
   where id=p_membership_id and membership_type='student' and status='approved'
   for update;
  if not found then raise exception 'Approved student membership not found'; end if;

  if exists (
    select 1 from public.institute_student_subjects ss
    where ss.membership_id=p_membership_id and ss.status='active' and ss.valid_to is null
    group by ss.subject_id having count(*) > 1
  ) then raise exception 'Multiple active teachers found for a subject; manager must resolve the assignment first'; end if;

  insert into public.institute_fee_items
    (membership_id,subject_id,teacher_id,academic_year,fee_month,unit_fee_iqd,billed_iqd,created_by)
  select p_membership_id, ss.subject_id, ss.teacher_id, v_membership.academic_year,
         p_fee_month, p_unit_fee_iqd, p_unit_fee_iqd, (select auth.uid())
    from public.institute_student_subjects ss
    join public.institute_subjects s on s.id=ss.subject_id and s.is_active
    join public.institute_teachers t on t.id=ss.teacher_id and t.is_active
   where ss.membership_id=p_membership_id and ss.status='active' and ss.valid_to is null
  on conflict (membership_id,subject_id,teacher_id,fee_month) do nothing;

  get diagnostics v_count = row_count;
  if v_count=0 and not exists (
    select 1 from public.institute_fee_items fi
    where fi.membership_id=p_membership_id and fi.fee_month=p_fee_month
  ) then raise exception 'No active subject/teacher assignments found'; end if;

  return query
  select fi.id,s.subject_name,t.full_name,fi.billed_iqd
    from public.institute_fee_items fi
    join public.institute_subjects s on s.id=fi.subject_id
    join public.institute_teachers t on t.id=fi.teacher_id
   where fi.membership_id=p_membership_id and fi.fee_month=p_fee_month
   order by s.subject_name,t.full_name;
end;
$$;

create or replace function public.institute_post_actual_receipt_v1(
  p_membership_id uuid,
  p_amount_iqd integer,
  p_payment_method text,
  p_allocations jsonb,
  p_idempotency_key uuid,
  p_external_reference text default null,
  p_mastercard_verified boolean default false,
  p_payer_name text default null,
  p_notes text default null
) returns table (receipt_id uuid, receipt_number bigint, amount_iqd integer,
  allocated_iqd bigint, unapplied_credit_iqd bigint)
language plpgsql security definer set search_path = ''
as $$
declare
  v_receipt public.institute_actual_receipts%rowtype;
  v_item record;
  v_total bigint := 0;
  v_alloc integer;
  v_teacher_share integer;
  v_fingerprint text;
begin
  if (select auth.uid()) is null or not (select public.is_institute_admin()) then
    raise exception 'Manager permission required' using errcode='42501';
  end if;
  if p_idempotency_key is null then raise exception 'An idempotency key is required'; end if;
  if p_amount_iqd is null or p_amount_iqd <= 0 then raise exception 'Receipt amount must be positive'; end if;
  if p_payment_method not in ('cash','mastercard') then raise exception 'Unsupported payment method'; end if;
  if p_payment_method='mastercard' and
     (not p_mastercard_verified or length(trim(coalesce(p_external_reference,'')))=0) then
    raise exception 'Mastercard must have a verified external reference';
  end if;
  if p_payment_method='cash' and (p_external_reference is not null or p_mastercard_verified) then
    raise exception 'Cash receipt cannot carry Mastercard verification fields';
  end if;
  if jsonb_typeof(coalesce(p_allocations,'[]'::jsonb)) <> 'array' then
    raise exception 'Allocations must be an array';
  end if;

  v_fingerprint := md5(concat_ws('|',
    p_membership_id::text, p_amount_iqd::text, p_payment_method,
    coalesce(p_allocations,'[]'::jsonb)::text,
    coalesce(trim(p_external_reference),''), p_mastercard_verified::text,
    coalesce(trim(p_payer_name),''), coalesce(trim(p_notes),'')));

  perform pg_advisory_xact_lock(hashtext('geel_future_institute_receipt_post'));
  perform 1 from public.institute_memberships
   where id=p_membership_id and membership_type='student' and status='approved'
   for update;
  if not found then raise exception 'Approved student membership not found'; end if;

  select * into v_receipt
    from public.institute_actual_receipts r
   where r.membership_id=p_membership_id and r.idempotency_key=p_idempotency_key;
  if found then
    if v_receipt.request_fingerprint <> v_fingerprint then
      raise exception 'Idempotency key was already used with a different receipt payload';
    end if;
    return query
    select v_receipt.id,v_receipt.receipt_number,v_receipt.amount_iqd,
      coalesce((select sum(a.allocated_iqd) from public.institute_receipt_allocations a where a.receipt_id=v_receipt.id),0)::bigint,
      v_receipt.amount_iqd-coalesce((select sum(a.allocated_iqd) from public.institute_receipt_allocations a where a.receipt_id=v_receipt.id),0)::bigint;
    return;
  end if;

  insert into public.institute_actual_receipts
    (membership_id,amount_iqd,payment_method,external_reference,idempotency_key,request_fingerprint,payer_name,notes,
     received_by,mastercard_verified)
  values (p_membership_id,p_amount_iqd,p_payment_method,
    case when p_payment_method='mastercard' then trim(p_external_reference) else null end,
    p_idempotency_key,v_fingerprint,
    nullif(trim(coalesce(p_payer_name,'')),''),nullif(trim(coalesce(p_notes,'')),''),
    (select auth.uid()),p_mastercard_verified)
  returning * into v_receipt;

  for v_item in
    select (x.value->>'fee_item_id')::uuid as fee_item_id,
           (x.value->>'amount_iqd')::integer as amount_iqd
      from jsonb_array_elements(coalesce(p_allocations,'[]'::jsonb)) x(value)
  loop
    if v_item.amount_iqd is null or v_item.amount_iqd <= 0 then raise exception 'Each allocation must be positive'; end if;
    perform 1 from public.institute_fee_items fi
     where fi.id=v_item.fee_item_id and fi.membership_id=p_membership_id
     for update;
    if not found then raise exception 'Fee item does not belong to this student'; end if;

    if v_item.amount_iqd + coalesce((
      select sum(a.allocated_iqd) from public.institute_receipt_allocations a
       where a.fee_item_id=v_item.fee_item_id
    ),0) > (select billed_iqd from public.institute_fee_items where id=v_item.fee_item_id) then
      raise exception 'Allocation exceeds remaining fee balance';
    end if;
    v_teacher_share := floor(v_item.amount_iqd::numeric * 0.60)::integer;
    insert into public.institute_receipt_allocations
      (receipt_id,fee_item_id,allocated_iqd,teacher_share_iqd,institute_share_iqd)
    values (v_receipt.id,v_item.fee_item_id,v_item.amount_iqd,
      v_teacher_share,v_item.amount_iqd-v_teacher_share);
    v_total := v_total + v_item.amount_iqd;
  end loop;

  if v_total > p_amount_iqd then raise exception 'Allocations exceed the received amount'; end if;
  return query select v_receipt.id,v_receipt.receipt_number,v_receipt.amount_iqd,
    v_total,p_amount_iqd-v_total;
end;
$$;

revoke all on function public.institute_issue_monthly_subject_fees_v1(uuid,date,integer) from public;
revoke all on function public.institute_post_actual_receipt_v1(uuid,integer,text,jsonb,uuid,text,boolean,text,text) from public;
grant execute on function public.institute_issue_monthly_subject_fees_v1(uuid,date,integer) to authenticated;
grant execute on function public.institute_post_actual_receipt_v1(uuid,integer,text,jsonb,uuid,text,boolean,text,text) to authenticated;


create or replace function public.institute_list_manager_fee_items_v1(p_membership_id uuid, p_fee_month date default null)
returns table (
  fee_item_id uuid, membership_id uuid, subject_id uuid, subject_name text,
  teacher_id uuid, teacher_name text, fee_month date, billed_iqd integer,
  allocated_iqd bigint, remaining_iqd bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select public.is_institute_admin()) then
    raise exception 'Manager permission required' using errcode='42501';
  end if;
  return query
  select fi.id,fi.membership_id,fi.subject_id,s.subject_name,fi.teacher_id,t.full_name,
    fi.fee_month,fi.billed_iqd,coalesce(sum(a.allocated_iqd),0)::bigint,
    (fi.billed_iqd-coalesce(sum(a.allocated_iqd),0))::bigint
  from public.institute_fee_items fi
  join public.institute_subjects s on s.id=fi.subject_id
  join public.institute_teachers t on t.id=fi.teacher_id
  left join public.institute_receipt_allocations a on a.fee_item_id=fi.id
  where fi.membership_id=p_membership_id
    and (p_fee_month is null or fi.fee_month=p_fee_month)
  group by fi.id,s.subject_name,t.full_name
  order by fi.fee_month desc,s.subject_name,t.full_name;
end;
$$;
revoke all on function public.institute_list_manager_fee_items_v1(uuid,date) from public;
grant execute on function public.institute_list_manager_fee_items_v1(uuid,date) to authenticated;

commit;

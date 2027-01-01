-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Existing production table: public.institute_teacher_accounts.
-- Existing UNIQUE(teacher_id) applies across all rows.
-- Business rule (2027-01-01): one teacher teaches exactly ONE subject.
-- Therefore one Auth user may have at most one ACTIVE teacher mapping.

begin;

do $preflight$
begin
  if exists (
    select 1 from public.institute_teacher_accounts
    where is_active
    group by user_id having count(*) > 1
  ) then
    raise exception 'Multiple active teacher mappings exist for one Auth user; reconcile manually before applying this review';
  end if;
end;
$preflight$;

create unique index if not exists institute_teacher_accounts_one_active_user
  on public.institute_teacher_accounts(user_id)
  where is_active;

-- Append-only audit trail for activation/deactivation of an existing mapping.
create table if not exists public.institute_teacher_account_events (
  id uuid primary key default gen_random_uuid(),
  mapping_id uuid not null,
  teacher_id uuid not null,
  user_id uuid not null,
  changed_by uuid not null,
  old_is_active boolean not null,
  new_is_active boolean not null,
  created_at timestamptz not null default statement_timestamp(),
  constraint institute_teacher_account_events_transition_check
    check (old_is_active <> new_is_active)
);

alter table public.institute_teacher_account_events enable row level security;
revoke all on table public.institute_teacher_account_events from public, anon, authenticated;

create or replace function public.institute_set_teacher_account_active(
  p_mapping_id uuid, p_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_mapping public.institute_teacher_accounts%rowtype;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then
    raise exception 'Only an institute manager may change teacher account links' using errcode = '42501';
  end if;
  if p_is_active is null then
    raise exception 'A boolean activation state is required';
  end if;
  select * into v_mapping
    from public.institute_teacher_accounts a
   where a.id = p_mapping_id
   for update;
  if not found then
    raise exception 'Teacher account mapping not found' using errcode = 'P0002';
  end if;
  if v_mapping.is_active = p_is_active then
    return;
  end if;
  if p_is_active and not exists (
    select 1 from public.institute_teachers t
     where t.id = v_mapping.teacher_id and t.is_active
  ) then
    raise exception 'Cannot activate a mapping for an inactive teacher record';
  end if;
  update public.institute_teacher_accounts
     set is_active = p_is_active, updated_at = statement_timestamp()
   where id = p_mapping_id;
  insert into public.institute_teacher_account_events
    (mapping_id, teacher_id, user_id, changed_by, old_is_active, new_is_active)
  values
    (v_mapping.id, v_mapping.teacher_id, v_mapping.user_id,
     (select auth.uid()), v_mapping.is_active, p_is_active);
end;
$function$;

revoke all on function public.institute_set_teacher_account_active(uuid, boolean) from public, anon;
grant execute on function public.institute_set_teacher_account_active(uuid, boolean) to authenticated;

create or replace function public.institute_link_teacher_account(
  p_teacher_id uuid, p_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare v_mapping_id uuid;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then
    raise exception 'Only an institute manager may link teacher accounts' using errcode = '42501';
  end if;
  if p_user_id is null or not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'A valid existing platform account is required';
  end if;
  perform 1 from public.institute_teachers t
   where t.id = p_teacher_id and t.is_active for update;
  if not found then
    raise exception 'Active teacher record not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.institute_teacher_accounts a where a.teacher_id = p_teacher_id) then
    raise exception 'Teacher record already has a mapping row; audited reassignment workflow required';
  end if;
  if exists (select 1 from public.institute_teacher_accounts a where a.user_id = p_user_id and a.is_active) then
    raise exception 'Auth user already belongs to an active teacher record; one subject per teacher account' using errcode = '23505';
  end if;
  insert into public.institute_teacher_accounts
    (teacher_id, user_id, is_active, created_by, created_at, updated_at)
  values (p_teacher_id, p_user_id, true, (select auth.uid()),
          statement_timestamp(), statement_timestamp())
  returning id into v_mapping_id;
  return v_mapping_id;
end;
$function$;

revoke all on function public.institute_link_teacher_account(uuid, uuid) from public, anon;
grant execute on function public.institute_link_teacher_account(uuid, uuid) to authenticated;

commit;

-- Required isolated tests:
-- 1. A manager can link one active teacher record to one Auth user.
-- 2. A second active teacher mapping for the same Auth user is rejected.
-- 3. A non-manager and anon cannot call the RPC.
-- 4. Duplicate teacher_id is rejected by the existing UNIQUE constraint.
-- 5. Inactive teacher records and unknown Auth UUIDs are rejected.
-- 6. One teacher application has exactly one subject; approval provisions
--    exactly one institute_teachers row and exactly one account mapping.
-- 7. A student may still have different teachers for different subjects.
-- 8. Deactivation/reactivation uses institute_set_teacher_account_active and
--    appends one event row for each real status transition; it never changes user_id.
-- 9. Reactivation of a user already mapped to another active teacher is rejected
--    by the partial unique index, and the failed RPC must leave no audit event.
-- 10. Reassignment to a different Auth user remains intentionally unsupported;
--     it requires a separately reviewed, audited manager-only procedure.
-- 11. Review function owner/EXECUTE ACL; add no client write grant.
--
-- Review artifact only. This transaction is NOT authorized for production.

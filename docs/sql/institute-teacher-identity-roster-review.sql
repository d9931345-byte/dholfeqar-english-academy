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
-- 8. Deactivation/reassignment/relink is NOT implemented here. It requires
--    an append-only audit event and a separately reviewed manager-only procedure.
-- 9. Review function owner/EXECUTE ACL; add no client write grant.
--
-- Review artifact only. This transaction is NOT authorized for production.

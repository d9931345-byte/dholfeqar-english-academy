-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Reconciles the EXISTING production institute_teacher_accounts table.
-- Do not CREATE or recreate that table.
--
-- Live shape confirmed by read-only inspection:
-- id, teacher_id, user_id, is_active, created_by, created_at, updated_at.
-- teacher_id already has a UNIQUE constraint across all rows.
-- Existing RLS permits manager/owner SELECT; authenticated clients have SELECT
-- only. No direct client write grant is required.

begin;

-- Preflight: this aborts rather than silently choosing a mapping if legacy
-- data ever contains more than one active teacher record for a user.
do $preflight$
begin
  if exists (
    select 1
      from public.institute_teacher_accounts
     where is_active
     group by user_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate active teacher-account mappings exist; manager reconciliation required';
  end if;
end;
$preflight$;

-- A user identity can be linked to at most one active teacher record.
-- The existing UNIQUE(teacher_id) already prevents multiple account rows
-- for a teacher record, including inactive history.
create unique index if not exists institute_teacher_accounts_one_active_user
  on public.institute_teacher_accounts(user_id)
  where is_active;

-- Manager-only linking RPC. It never accepts a teacher name as identity,
-- never creates an Auth user, and never accepts/stores a password.
create or replace function public.institute_link_teacher_account(
  p_teacher_id uuid,
  p_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_mapping_id uuid;
begin
  if (select auth.uid()) is null
     or not exists (
       select 1 from public.institute_admins ia
        where ia.user_id = (select auth.uid())
     ) then
    raise exception 'Only an institute manager may link teacher accounts'
      using errcode = '42501';
  end if;

  if p_user_id is null or not exists (
    select 1 from auth.users u where u.id = p_user_id
  ) then
    raise exception 'A valid existing platform account is required';
  end if;

  perform 1
    from public.institute_teachers t
   where t.id = p_teacher_id
     and t.is_active
   for update;

  if not found then
    raise exception 'Active teacher record not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.institute_teacher_accounts a
     where a.teacher_id = p_teacher_id
  ) then
    raise exception 'This teacher record already has an account mapping; manager review required';
  end if;

  if exists (
    select 1 from public.institute_teacher_accounts a
     where a.user_id = p_user_id and a.is_active
  ) then
    raise exception 'This platform account is already linked to an active teacher record';
  end if;

  insert into public.institute_teacher_accounts (
    teacher_id, user_id, is_active, created_by, created_at, updated_at
  ) values (
    p_teacher_id, p_user_id, true, (select auth.uid()),
    statement_timestamp(), statement_timestamp()
  )
  returning id into v_mapping_id;

  return v_mapping_id;
end;
$function$;

revoke all on function public.institute_link_teacher_account(uuid, uuid)
  from public, anon;
grant execute on function public.institute_link_teacher_account(uuid, uuid)
  to authenticated;

commit;

-- Tests before production:
-- 1. Manager JWT can link an existing active teacher to an existing Auth user.
-- 2. Non-manager and anon cannot call the RPC.
-- 3. A teacher cannot self-link or alter their own mapping.
-- 4. Duplicate teacher_id and duplicate active user_id are rejected.
-- 5. Inactive teacher records and unknown Auth UUIDs are rejected.
-- 6. Deactivation/relink procedure is separately audited; this RPC never
--    silently reassigns an existing teacher mapping.
-- 7. Function owner and EXECUTE ACL are reviewed.
-- 8. Verify no authenticated INSERT/UPDATE/DELETE grant was added to table.
--
-- This is a review artifact only. No production DDL or RPC was executed.

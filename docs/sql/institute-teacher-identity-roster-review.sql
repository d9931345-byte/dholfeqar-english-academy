-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Existing production table columns: id, teacher_id, user_id, is_active, created_by, created_at, updated_at.
-- teacher_id is UNIQUE across all rows. Authenticated clients currently have SELECT only.
--
-- One Auth user may own MULTIPLE institute_teachers rows (one per subject).
-- The live institute-teacher-requests Edge Function provisions this exact shape.
-- Therefore user_id MUST NOT be unique, even among active rows.

begin;

-- Intentionally NO unique index on user_id. The previously proposed
-- institute_teacher_accounts_one_active_user index was incorrect.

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
  -- Multiple teacher_id rows for the same p_user_id are intentional.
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

-- Required tests:
-- 1. Manager can link multiple subject-specific teacher records to one Auth user.
-- 2. Non-manager and anon cannot call the RPC.
-- 3. Duplicate teacher_id is rejected by the existing unique constraint.
-- 4. Inactive teacher records and unknown Auth UUIDs are rejected.
-- 5. Deactivation/reassignment/relink is NOT implemented here. It requires an
--    append-only audit event and a separately reviewed manager-only procedure.
-- 6. Review function owner/EXECUTE ACL; add no client write grant.
--
-- Review artifact only. No production DDL or RPC was executed.

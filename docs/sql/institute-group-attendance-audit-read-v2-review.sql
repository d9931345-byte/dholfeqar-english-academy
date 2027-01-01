-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Manager-only read access to the append-only attendance correction audit.
-- Depends on institute_attendance_change_audit and timetable v2 attendance records.

begin;

create or replace function public.institute_list_group_attendance_audit_v2(
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_session_id uuid default null,
  p_limit integer default 100
)
returns table (
  audit_id uuid,
  attendance_record_id uuid,
  session_id uuid,
  student_membership_id uuid,
  actor_user_id uuid,
  old_status text,
  new_status text,
  reason text,
  changed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only institute manager may view attendance audit'
      using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'Audit limit must be between 1 and 500'
      using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_to < p_from then
    raise exception 'Audit end must not precede audit start'
      using errcode = '22023';
  end if;
  if (p_from is null) <> (p_to is null) then
    raise exception 'Provide both audit range bounds or neither'
      using errcode = '22023';
  end if;
  if p_from is not null and p_to > p_from + interval '93 days' then
    raise exception 'Audit range must not exceed 93 days'
      using errcode = '22023';
  end if;

  return query
  select a.id, a.attendance_record_id, r.session_id,
         r.student_membership_id, a.actor_user_id,
         a.old_status, a.new_status, a.reason, a.changed_at
    from public.institute_attendance_change_audit a
    join public.institute_attendance_records r
      on r.id = a.attendance_record_id
   where (p_session_id is null or r.session_id = p_session_id)
     and (p_from is null or a.changed_at between p_from and p_to)
   order by a.changed_at desc, a.id desc
   limit p_limit;
end;
$function$;

revoke all on function public.institute_list_group_attendance_audit_v2(timestamptz,timestamptz,uuid,integer)
  from public,anon;
grant execute on function public.institute_list_group_attendance_audit_v2(timestamptz,timestamptz,uuid,integer)
  to authenticated;

-- No direct audit-table grants. The reader is manager-only and bounded.
-- Verify actual audit column names and v2 FK alignment in the consolidated
-- migration; execute role and pagination tests in an isolated database.
rollback;

-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Attendance RPCs aligned to normalized group timetable v2.
-- Depends on:
--   institute_group_timetable_v2_review.sql
--   institute_attendance_records
--   institute_attendance_change_audit
-- No direct table grants are added.

begin;

create or replace function public.institute_mark_group_attendance_v2(
  p_session_id uuid,
  p_student_membership_id uuid,
  p_attendance_status text,
  p_teacher_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_session public.institute_timetable_sessions_v2%rowtype;
  v_record_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_attendance_status not in ('present','absent','late','excused') then
    raise exception 'Unsupported attendance status' using errcode = '22023';
  end if;

  select * into v_session
    from public.institute_timetable_sessions_v2
   where id = p_session_id
   for update;
  if not found or v_session.session_status <> 'scheduled' then
    raise exception 'Scheduled session not found';
  end if;

  if not exists (
    select 1 from public.institute_timetable_session_students_v2 ss
     where ss.session_id = p_session_id
       and ss.student_membership_id = p_student_membership_id
  ) then
    raise exception 'Student is not in this session roster';
  end if;

  if not (select public.is_institute_admin()) and not exists (
    select 1 from public.institute_teacher_accounts a
     join public.institute_teachers t on t.id = a.teacher_id
    where a.user_id = v_actor and a.is_active and t.is_active
      and a.teacher_id = v_session.teacher_id
      and exists (
        select 1 from public.institute_memberships tm
         where tm.user_id = v_actor and tm.teacher_id = a.teacher_id
           and tm.membership_type = 'teacher' and tm.status = 'approved'
      )
  ) then
    raise exception 'Only this session teacher or institute manager may mark attendance'
      using errcode = '42501';
  end if;

  insert into public.institute_attendance_records (
    session_id,student_membership_id,attendance_status,teacher_note,marked_by
  ) values (
    p_session_id,p_student_membership_id,p_attendance_status,
    nullif(left(btrim(coalesce(p_teacher_note,'')),1000),''),v_actor
  )
  on conflict (session_id,student_membership_id) do nothing
  returning id into v_record_id;

  if v_record_id is null then
    if not exists (
      select 1 from public.institute_attendance_records r
       where r.session_id = p_session_id
         and r.student_membership_id = p_student_membership_id
         and r.attendance_status = p_attendance_status
         and coalesce(r.teacher_note,'') =
             coalesce(nullif(left(btrim(coalesce(p_teacher_note,'')),1000),''),'')
    ) then
      raise exception 'Attendance already exists with different details; use correction workflow';
    end if;
    select id into v_record_id from public.institute_attendance_records
     where session_id = p_session_id
       and student_membership_id = p_student_membership_id;
  end if;
  return v_record_id;
end;
$function$;

create or replace function public.institute_correct_group_attendance_v2(
  p_attendance_record_id uuid,
  p_new_status text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_record public.institute_attendance_records%rowtype;
  v_session public.institute_timetable_sessions_v2%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_new_status not in ('present','absent','late','excused') then
    raise exception 'Unsupported attendance status' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'Correction reason is required' using errcode = '22023';
  end if;

  select * into v_record from public.institute_attendance_records
   where id = p_attendance_record_id for update;
  if not found then
    raise exception 'Attendance record not found' using errcode = 'P0002';
  end if;
  select * into v_session from public.institute_timetable_sessions_v2
   where id = v_record.session_id;
  if not found then
    raise exception 'Attendance session not found';
  end if;

  if not (select public.is_institute_admin()) and not exists (
    select 1 from public.institute_teacher_accounts a
     join public.institute_teachers t on t.id = a.teacher_id
    where a.user_id = v_actor and a.is_active and t.is_active
      and a.teacher_id = v_session.teacher_id
      and exists (
        select 1 from public.institute_memberships tm
         where tm.user_id = v_actor and tm.teacher_id = a.teacher_id
           and tm.membership_type = 'teacher' and tm.status = 'approved'
      )
  ) then
    raise exception 'Only the session teacher or institute manager may correct attendance'
      using errcode = '42501';
  end if;

  if v_record.attendance_status = p_new_status then
    raise exception 'New status matches current status';
  end if;

  insert into public.institute_attendance_change_audit (
    attendance_record_id,actor_user_id,old_status,new_status,reason
  ) values (
    v_record.id,v_actor,v_record.attendance_status,p_new_status,left(btrim(p_reason),1000)
  );

  update public.institute_attendance_records
     set attendance_status = p_new_status,
         updated_at = statement_timestamp()
   where id = v_record.id;
end;
$function$;

revoke all on function public.institute_mark_group_attendance_v2(uuid,uuid,text,text)
  from public,anon;
grant execute on function public.institute_mark_group_attendance_v2(uuid,uuid,text,text)
  to authenticated;
revoke all on function public.institute_correct_group_attendance_v2(uuid,text,text)
  from public,anon;
grant execute on function public.institute_correct_group_attendance_v2(uuid,text,text)
  to authenticated;

-- Required before release:
-- * change institute_attendance_records.session_id FK to timetable v2 in the
--   consolidated migration; do not keep a mixed v1/v2 FK.
-- * confirm attendance table has the unique(session_id,student_membership_id)
--   constraint; it exists in the original storage draft.
-- * add manager-only audit read RPC/view and student/verified-guardian reads.
-- * test roster snapshot immutability, concurrent retries and correction races.
rollback;

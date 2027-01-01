-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Narrow attendance marking and correction RPCs.
-- Depends on institute_academic_operations_guardian_review.sql and the
-- canonical institute_student_subjects / teacher-account mapping tables.
-- No direct table grants are added here.

begin;

create table public.institute_attendance_change_audit (
  id uuid primary key default gen_random_uuid(),
  attendance_record_id uuid not null
    references public.institute_attendance_records(id) on delete restrict,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  old_status text not null,
  new_status text not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  changed_at timestamptz not null default statement_timestamp()
);
create index institute_attendance_audit_record_idx
  on public.institute_attendance_change_audit(attendance_record_id,changed_at desc);
alter table public.institute_attendance_change_audit enable row level security;
revoke all on public.institute_attendance_change_audit from public,anon,authenticated;

create or replace function public.institute_mark_attendance(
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
  v_session public.institute_timetable_sessions%rowtype;
  v_assignment public.institute_student_subjects%rowtype;
  v_record_id uuid;
  v_is_manager boolean;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_attendance_status not in ('present','absent','late','excused') then
    raise exception 'Unsupported attendance status' using errcode = '22023';
  end if;

  select * into v_session
    from public.institute_timetable_sessions
   where id = p_session_id
   for update;
  if not found or v_session.session_status <> 'scheduled' then
    raise exception 'Scheduled session not found';
  end if;

  select s.* into v_assignment
    from public.institute_student_subjects s
   where s.id = v_session.student_subject_id
     and s.membership_id = p_student_membership_id
     and s.status = 'active'
     and s.valid_to is null
   for update;
  if not found then
    raise exception 'Student does not have the active subject assignment for this session';
  end if;

  v_is_manager := (select public.is_institute_admin());
  if not v_is_manager and not exists (
    select 1 from public.institute_teacher_accounts a
     join public.institute_teachers t on t.id = a.teacher_id
    where a.user_id = v_actor
      and a.is_active
      and t.is_active
      and a.teacher_id = v_assignment.teacher_id
  ) then
    raise exception 'Only the assigned teacher or institute manager may mark attendance'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.institute_class_assignments ca
     where ca.membership_id = p_student_membership_id
       and ca.class_id = v_session.class_id
       and ca.valid_to is null
  ) then
    raise exception 'Student is not currently assigned to this class';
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
    -- A retry is idempotent only when the payload matches the existing row.
    -- A different status must use the audited correction RPC.
    if not exists (
      select 1 from public.institute_attendance_records r
       where r.session_id = p_session_id
         and r.student_membership_id = p_student_membership_id
         and r.attendance_status = p_attendance_status
         and coalesce(r.teacher_note,'') =
             coalesce(nullif(left(btrim(coalesce(p_teacher_note,'')),1000),''),'')
    ) then
      raise exception 'Attendance already exists with different details; use the correction workflow';
    end if;
    select id into v_record_id
      from public.institute_attendance_records
     where session_id = p_session_id
       and student_membership_id = p_student_membership_id;
  end if;
  return v_record_id;
end;
$function$;

create or replace function public.institute_correct_attendance(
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
  v_session public.institute_timetable_sessions%rowtype;
  v_assignment public.institute_student_subjects%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_new_status not in ('present','absent','late','excused') then
    raise exception 'Unsupported attendance status' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'A correction reason is required' using errcode = '22023';
  end if;

  select * into v_record
    from public.institute_attendance_records
   where id = p_attendance_record_id
   for update;
  if not found then
    raise exception 'Attendance record not found' using errcode = 'P0002';
  end if;

  select * into v_session
    from public.institute_timetable_sessions
   where id = v_record.session_id;
  select * into v_assignment
    from public.institute_student_subjects
   where id = v_session.student_subject_id;

  if not (select public.is_institute_admin()) and not exists (
    select 1 from public.institute_teacher_accounts a
     join public.institute_teachers t on t.id = a.teacher_id
    where a.user_id = v_actor and a.is_active and t.is_active
      and a.teacher_id = v_assignment.teacher_id
  ) then
    raise exception 'Only the assigned teacher or institute manager may correct attendance'
      using errcode = '42501';
  end if;

  if not (select public.is_institute_admin())
     and (v_assignment.valid_to is not null or v_assignment.status <> 'active') then
    raise exception 'Only the manager may correct attendance for a historical assignment'
      using errcode = '42501';
  end if;

  if v_record.attendance_status = p_new_status then
    raise exception 'The new status matches the current status';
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

revoke all on function public.institute_mark_attendance(uuid,uuid,text,text)
  from public,anon;
grant execute on function public.institute_mark_attendance(uuid,uuid,text,text)
  to authenticated;
revoke all on function public.institute_correct_attendance(uuid,text,text)
  from public,anon;
grant execute on function public.institute_correct_attendance(uuid,text,text)
  to authenticated;

-- Important review findings before release:
-- 1. Verify the teacher can only mark a student in a currently assigned class
--    and exact subject assignment; this RPC checks both.
-- 2. Add a unique index on (session_id, student_membership_id) already present
--    in the attendance table definition; retries return the existing row.
-- 3. Run concurrent insert/correction tests with real isolated JWT identities.
-- 4. Build student/verified-guardian SELECT views separately; do not grant
--    direct access to attendance or audit tables.
-- 5. A manager-only audit query/view must be added for correction history.
rollback;

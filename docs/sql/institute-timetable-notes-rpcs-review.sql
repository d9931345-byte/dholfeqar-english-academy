-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Timetable conflict-safe manager RPCs and assigned-teacher note RPCs.
-- Depends on the academic organization and guardian/attendance table drafts.
-- No direct table grants are added.

begin;

create or replace function public.institute_save_timetable_session(
  p_session_id uuid,
  p_academic_year text,
  p_class_id uuid,
  p_student_subject_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_room_label text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_class public.institute_classes%rowtype;
  v_assignment public.institute_student_subjects%rowtype;
  v_session_id uuid;
  v_local_date date;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may manage the timetable'
      using errcode = '42501';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Session end must be after its start' using errcode = '22023';
  end if;
  if p_academic_year is null or char_length(btrim(p_academic_year)) not between 4 and 20 then
    raise exception 'Invalid academic year' using errcode = '22023';
  end if;

  select * into v_class from public.institute_classes
   where id = p_class_id and status = 'active'
   for update;
  if not found or v_class.academic_year <> p_academic_year then
    raise exception 'Active class for the selected academic year not found';
  end if;

  select * into v_assignment from public.institute_student_subjects
   where id = p_student_subject_id and status = 'active' and valid_to is null
   for update;
  if not found then
    raise exception 'Current student-subject assignment not found';
  end if;

  -- Lock both resources in deterministic order to serialize concurrent edits.
  perform pg_advisory_xact_lock(hashtextextended('institute-class:' || p_class_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended('institute-teacher:' || v_assignment.teacher_id::text,0));

  if exists (
    select 1 from public.institute_timetable_sessions s
     where s.session_status = 'scheduled'
       and s.id is distinct from p_session_id
       and s.class_id = p_class_id
       and tstzrange(s.starts_at,s.ends_at,'[)') &&
           tstzrange(p_starts_at,p_ends_at,'[)')
  ) then
    raise exception 'This class already has an overlapping session';
  end if;

  if exists (
    select 1
      from public.institute_timetable_sessions s
      join public.institute_student_subjects old_assignment
        on old_assignment.id = s.student_subject_id
     where s.session_status = 'scheduled'
       and s.id is distinct from p_session_id
       and old_assignment.teacher_id = v_assignment.teacher_id
       and tstzrange(s.starts_at,s.ends_at,'[)') &&
           tstzrange(p_starts_at,p_ends_at,'[)')
  ) then
    raise exception 'This teacher already has an overlapping session';
  end if;

  v_local_date := (p_starts_at at time zone 'Asia/Baghdad')::date;

  if p_session_id is null then
    insert into public.institute_timetable_sessions (
      academic_year,class_id,student_subject_id,session_date,starts_at,ends_at,
      room_label,session_status,created_by,updated_by
    ) values (
      p_academic_year,p_class_id,p_student_subject_id,v_local_date,p_starts_at,p_ends_at,
      nullif(left(btrim(coalesce(p_room_label,'')),80),''),'scheduled',v_actor,v_actor
    ) returning id into v_session_id;
  else
    update public.institute_timetable_sessions
       set academic_year = p_academic_year,
           class_id = p_class_id,
           student_subject_id = p_student_subject_id,
           session_date = v_local_date,
           starts_at = p_starts_at,
           ends_at = p_ends_at,
           room_label = nullif(left(btrim(coalesce(p_room_label,'')),80),''),
           updated_by = v_actor,
           updated_at = statement_timestamp()
     where id = p_session_id and session_status = 'scheduled'
     returning id into v_session_id;
    if v_session_id is null then
      raise exception 'Only an existing scheduled session can be updated';
    end if;
  end if;

  return v_session_id;
end;
$function$;

create or replace function public.institute_cancel_timetable_session(
  p_session_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_session public.institute_timetable_sessions%rowtype;
  v_assignment public.institute_student_subjects%rowtype;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may cancel sessions'
      using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'A cancellation reason is required' using errcode = '22023';
  end if;

  select * into v_session from public.institute_timetable_sessions
   where id = p_session_id for update;
  if not found or v_session.session_status <> 'scheduled' then
    raise exception 'Scheduled session not found';
  end if;
  select * into v_assignment from public.institute_student_subjects
   where id = v_session.student_subject_id;

  update public.institute_timetable_sessions
     set session_status = 'cancelled',
         room_label = left(
           coalesce(room_label,'') ||
           case when room_label is null or room_label = '' then '' else ' | ' end ||
           'Cancellation: ' || left(btrim(p_reason),500), 80
         ),
         updated_by = v_actor,
         updated_at = statement_timestamp()
   where id = v_session.id;
end;
$function$;

create or replace function public.institute_save_teacher_note(
  p_note_id uuid,
  p_student_subject_id uuid,
  p_student_membership_id uuid,
  p_note_text text,
  p_visibility text default 'manager_only'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_assignment public.institute_student_subjects%rowtype;
  v_note_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_note_text,'')),'') is null
     or char_length(btrim(p_note_text)) > 2000 then
    raise exception 'Note must contain 1 to 2000 characters' using errcode = '22023';
  end if;
  if p_visibility not in ('manager_only','student_and_verified_guardian') then
    raise exception 'Unsupported note visibility' using errcode = '22023';
  end if;

  select * into v_assignment from public.institute_student_subjects
   where id = p_student_subject_id
     and membership_id = p_student_membership_id
   for update;
  if not found then
    raise exception 'Student-subject assignment not found';
  end if;

  if not (select public.is_institute_admin()) and not exists (
    select 1 from public.institute_teacher_accounts a
     join public.institute_teachers t on t.id = a.teacher_id
    where a.user_id = v_actor and a.is_active and t.is_active
      and a.teacher_id = v_assignment.teacher_id
  ) then
    raise exception 'Only the assigned teacher or institute manager may manage this note'
      using errcode = '42501';
  end if;

  if p_note_id is null then
    insert into public.institute_teacher_notes (
      student_subject_id,student_membership_id,note_text,visibility,
      created_by,updated_by
    ) values (
      p_student_subject_id,p_student_membership_id,btrim(p_note_text),
      p_visibility,v_actor,v_actor
    ) returning id into v_note_id;
  else
    update public.institute_teacher_notes
       set note_text = btrim(p_note_text),
           visibility = p_visibility,
           updated_by = v_actor,
           updated_at = statement_timestamp()
     where id = p_note_id
       and student_subject_id = p_student_subject_id
       and student_membership_id = p_student_membership_id
       and archived_at is null
     returning id into v_note_id;
    if v_note_id is null then
      raise exception 'Active note for this assignment not found';
    end if;
  end if;
  return v_note_id;
end;
$function$;

revoke all on function public.institute_save_timetable_session(uuid,text,uuid,uuid,timestamptz,timestamptz,text)
  from public,anon;
grant execute on function public.institute_save_timetable_session(uuid,text,uuid,uuid,timestamptz,timestamptz,text)
  to authenticated;
revoke all on function public.institute_cancel_timetable_session(uuid,text)
  from public,anon;
grant execute on function public.institute_cancel_timetable_session(uuid,text)
  to authenticated;
revoke all on function public.institute_save_teacher_note(uuid,uuid,uuid,text,text)
  from public,anon;
grant execute on function public.institute_save_teacher_note(uuid,uuid,uuid,text,text)
  to authenticated;

-- REVIEW BLOCKERS:
-- * Confirm the class assignment model: timetable currently stores a class and
--   one student-subject assignment, so a group lesson can only be represented
--   when that assignment is a valid representative for the whole class.
--   Prefer a normalized session_subject/teacher table if lessons can contain
--   multiple students' assignments.
-- * Cancellation reason must be moved to a dedicated column/audit table;
--   do not rely on room_label. This draft keeps schema compatibility but is
--   NOT production-ready until that correction is made.
-- * Validate assignment class compatibility for every student; current model
--   lacks a direct class_id on institute_student_subjects.
-- * Add append-only note change audit and archived-note RPC.
-- * Add isolated concurrency tests proving class and teacher overlap locks.
rollback;

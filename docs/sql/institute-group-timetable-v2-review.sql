-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Normalized group timetable model. Supersedes the single-student-assignment
-- timetable shape in institute-academic-operations-guardian-review.sql.
-- Do not combine both definitions in a migration.

begin;

create table public.institute_timetable_sessions_v2 (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null,
  class_id uuid not null references public.institute_classes(id) on delete restrict,
  subject_id uuid not null references public.institute_subjects(id) on delete restrict,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  session_date date not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  room_label text,
  session_status text not null default 'scheduled'
    check (session_status in ('scheduled','completed','cancelled')),
  cancellation_reason text,
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  check (ends_at > starts_at),
  check (session_date = (starts_at at time zone 'Asia/Baghdad')::date),
  check (
    (session_status = 'cancelled' and cancellation_reason is not null
      and char_length(btrim(cancellation_reason)) between 1 and 1000)
    or (session_status <> 'cancelled' and cancellation_reason is null)
  )
);

create index institute_timetable_v2_class_start_idx
  on public.institute_timetable_sessions_v2(class_id,starts_at);
create index institute_timetable_v2_teacher_start_idx
  on public.institute_timetable_sessions_v2(teacher_id,starts_at);

-- Snapshot of eligible students for the session. It is immutable history:
-- transfers later do not rewrite who was rostered when the lesson was planned.
create table public.institute_timetable_session_students_v2 (
  session_id uuid not null
    references public.institute_timetable_sessions_v2(id) on delete restrict,
  student_membership_id uuid not null
    references public.institute_memberships(id) on delete restrict,
  student_subject_assignment_id uuid not null
    references public.institute_student_subjects(id) on delete restrict,
  added_at timestamptz not null default statement_timestamp(),
  primary key(session_id,student_membership_id),
  unique(session_id,student_subject_assignment_id)
);

alter table public.institute_timetable_sessions_v2 enable row level security;
alter table public.institute_timetable_session_students_v2 enable row level security;
revoke all on public.institute_timetable_sessions_v2,
  public.institute_timetable_session_students_v2 from public,anon,authenticated;

create or replace function public.institute_create_group_session_v2(
  p_academic_year text,
  p_class_id uuid,
  p_subject_id uuid,
  p_teacher_id uuid,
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
  v_teacher public.institute_teachers%rowtype;
  v_session_id uuid;
  v_count integer;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may create timetable sessions'
      using errcode = '42501';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Session end must be after start' using errcode = '22023';
  end if;

  select * into v_class from public.institute_classes
   where id = p_class_id and status = 'active'
   for update;
  if not found or v_class.academic_year <> p_academic_year then
    raise exception 'Active class for academic year not found';
  end if;

  select * into v_teacher from public.institute_teachers
   where id = p_teacher_id and is_active
     and subject = (select subject_name from public.institute_subjects
                    where id = p_subject_id and stage = v_class.stage and is_active);
  if not found then
    raise exception 'Active teacher does not teach this subject';
  end if;

  -- Serialize checks for both class and teacher against concurrent creators.
  perform pg_advisory_xact_lock(hashtextextended('institute-class:'||p_class_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended('institute-teacher:'||p_teacher_id::text,0));

  if exists (
    select 1 from public.institute_timetable_sessions_v2 s
     where s.session_status = 'scheduled' and s.class_id = p_class_id
       and tstzrange(s.starts_at,s.ends_at,'[)') &&
           tstzrange(p_starts_at,p_ends_at,'[)')
  ) then
    raise exception 'Class already has an overlapping session';
  end if;
  if exists (
    select 1 from public.institute_timetable_sessions_v2 s
     where s.session_status = 'scheduled' and s.teacher_id = p_teacher_id
       and tstzrange(s.starts_at,s.ends_at,'[)') &&
           tstzrange(p_starts_at,p_ends_at,'[)')
  ) then
    raise exception 'Teacher already has an overlapping session';
  end if;

  insert into public.institute_timetable_sessions_v2 (
    academic_year,class_id,subject_id,teacher_id,session_date,starts_at,ends_at,
    room_label,created_by,updated_by
  ) values (
    p_academic_year,p_class_id,p_subject_id,p_teacher_id,
    (p_starts_at at time zone 'Asia/Baghdad')::date,p_starts_at,p_ends_at,
    nullif(left(btrim(coalesce(p_room_label,'')),80),''),v_actor,v_actor
  ) returning id into v_session_id;

  -- Snapshot only currently enrolled students who have an active assignment
  -- to this exact subject and teacher and a current assignment to this class.
  insert into public.institute_timetable_session_students_v2 (
    session_id,student_membership_id,student_subject_assignment_id
  )
  select v_session_id, ss.membership_id, ss.id
    from public.institute_student_subjects ss
    join public.institute_class_assignments ca
      on ca.membership_id = ss.membership_id and ca.class_id = p_class_id
     and ca.valid_to is null
   where ss.subject_id = p_subject_id and ss.teacher_id = p_teacher_id
     and ss.status = 'active' and ss.valid_to is null
   order by ss.membership_id
   for update of ss;

  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'No active students in this class are assigned to this subject and teacher';
  end if;

  return v_session_id;
end;
$function$;

revoke all on function public.institute_create_group_session_v2(text,uuid,uuid,uuid,timestamptz,timestamptz,text)
  from public,anon;
grant execute on function public.institute_create_group_session_v2(text,uuid,uuid,uuid,timestamptz,timestamptz,text)
  to authenticated;

-- Attendance must now reference session_id + student_membership_id and verify
-- a row exists in institute_timetable_session_students_v2. The earlier
-- attendance RPC draft targets the superseded schema and must be rewritten.
-- Student/teacher/guardian read models and update/cancel RPCs are still needed.
-- Verify class/teacher lock ordering and all concurrent overlap cases in pgTAP.
rollback;

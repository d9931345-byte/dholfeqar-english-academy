-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Update/cancel lifecycle for normalized group timetable v2.
-- Depends on institute-group-timetable-v2-review.sql.

begin;

create or replace function public.institute_update_group_session_v2(
  p_session_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_room_label text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_session public.institute_timetable_sessions_v2%rowtype;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may update timetable sessions'
      using errcode = '42501';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Session end must be after start' using errcode = '22023';
  end if;

  select * into v_session
    from public.institute_timetable_sessions_v2
   where id = p_session_id
   for update;
  if not found or v_session.session_status <> 'scheduled' then
    raise exception 'Scheduled session not found';
  end if;

  -- Serialize against create/update operations for both resources.
  perform pg_advisory_xact_lock(hashtextextended('institute-class:'||v_session.class_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended('institute-teacher:'||v_session.teacher_id::text,0));

  if exists (
    select 1 from public.institute_timetable_sessions_v2 s
     where s.id <> p_session_id and s.session_status = 'scheduled'
       and s.class_id = v_session.class_id
       and tstzrange(s.starts_at,s.ends_at,'[)') &&
           tstzrange(p_starts_at,p_ends_at,'[)')
  ) then
    raise exception 'Class already has an overlapping session';
  end if;
  if exists (
    select 1 from public.institute_timetable_sessions_v2 s
     where s.id <> p_session_id and s.session_status = 'scheduled'
       and s.teacher_id = v_session.teacher_id
       and tstzrange(s.starts_at,s.ends_at,'[)') &&
           tstzrange(p_starts_at,p_ends_at,'[)')
  ) then
    raise exception 'Teacher already has an overlapping session';
  end if;

  update public.institute_timetable_sessions_v2
     set starts_at = p_starts_at,
         ends_at = p_ends_at,
         session_date = (p_starts_at at time zone 'Asia/Baghdad')::date,
         room_label = nullif(left(btrim(coalesce(p_room_label,'')),80),''),
         updated_by = v_actor,
         updated_at = statement_timestamp()
   where id = p_session_id;
end;
$function$;

create or replace function public.institute_cancel_group_session_v2(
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
  v_session public.institute_timetable_sessions_v2%rowtype;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may cancel timetable sessions'
      using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'Cancellation reason is required' using errcode = '22023';
  end if;

  select * into v_session
    from public.institute_timetable_sessions_v2
   where id = p_session_id
   for update;
  if not found or v_session.session_status <> 'scheduled' then
    raise exception 'Scheduled session not found';
  end if;

  update public.institute_timetable_sessions_v2
     set session_status = 'cancelled',
         cancellation_reason = left(btrim(p_reason),1000),
         updated_by = v_actor,
         updated_at = statement_timestamp()
   where id = p_session_id;
end;
$function$;

revoke all on function public.institute_update_group_session_v2(uuid,timestamptz,timestamptz,text)
  from public,anon;
grant execute on function public.institute_update_group_session_v2(uuid,timestamptz,timestamptz,text)
  to authenticated;
revoke all on function public.institute_cancel_group_session_v2(uuid,text)
  from public,anon;
grant execute on function public.institute_cancel_group_session_v2(uuid,text)
  to authenticated;

-- Identity (class/subject/teacher) is deliberately immutable after creation so
-- the frozen student roster cannot become inconsistent with the session.
-- Rescheduling changes time/room only. A cancelled session is terminal.
-- Tests still required: concurrent update/create overlap, cancel/update race,
-- timezone boundary, and attempted mutation by non-manager.
rollback;

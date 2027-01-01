-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Append-only manager audit for group timetable v2 reschedule/cancellation.
-- Depends on institute-group-timetable-v2-review.sql. This file is the sole
-- authoritative definition of update/cancel RPCs because it writes the
-- append-only audit record atomically with each timetable change.

begin;

create table public.institute_timetable_session_audit_v2 (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null
    references public.institute_timetable_sessions_v2(id) on delete restrict,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('rescheduled','cancelled')),
  old_starts_at timestamptz not null,
  old_ends_at timestamptz not null,
  new_starts_at timestamptz not null,
  new_ends_at timestamptz not null,
  old_room_label text,
  new_room_label text,
  reason text,
  changed_at timestamptz not null default statement_timestamp(),
  check (new_ends_at > new_starts_at),
  check (
    (action = 'cancelled' and reason is not null
      and char_length(btrim(reason)) between 1 and 1000)
    or (action = 'rescheduled' and reason is null)
  )
);

create index institute_timetable_session_audit_v2_session_idx
  on public.institute_timetable_session_audit_v2(session_id,changed_at desc);

alter table public.institute_timetable_session_audit_v2 enable row level security;
revoke all on public.institute_timetable_session_audit_v2 from public,anon,authenticated;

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
  v_room text := nullif(left(btrim(coalesce(p_room_label,'')),80),'');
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
         room_label = v_room,
         updated_by = v_actor,
         updated_at = statement_timestamp()
   where id = p_session_id;

  insert into public.institute_timetable_session_audit_v2
    (session_id,actor_user_id,action,old_starts_at,old_ends_at,new_starts_at,new_ends_at,
     old_room_label,new_room_label)
  values (p_session_id,v_actor,'rescheduled',v_session.starts_at,v_session.ends_at,
          p_starts_at,p_ends_at,v_session.room_label,v_room);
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
  v_reason text := left(btrim(coalesce(p_reason,'')),1000);
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may cancel timetable sessions'
      using errcode = '42501';
  end if;
  if nullif(v_reason,'') is null then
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
         cancellation_reason = v_reason,
         updated_by = v_actor,
         updated_at = statement_timestamp()
   where id = p_session_id;

  insert into public.institute_timetable_session_audit_v2
    (session_id,actor_user_id,action,old_starts_at,old_ends_at,new_starts_at,new_ends_at,
     old_room_label,new_room_label,reason)
  values (p_session_id,v_actor,'cancelled',v_session.starts_at,v_session.ends_at,
          v_session.starts_at,v_session.ends_at,v_session.room_label,v_session.room_label,v_reason);
end;
$function$;

create or replace function public.institute_list_group_session_audit_v2(
  p_session_id uuid,
  p_limit integer default 100
)
returns table (
  audit_id uuid,
  action text,
  old_starts_at timestamptz,
  old_ends_at timestamptz,
  new_starts_at timestamptz,
  new_ends_at timestamptz,
  old_room_label text,
  new_room_label text,
  reason text,
  changed_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not (select public.is_institute_admin()) then
    raise exception 'Only institute manager may read timetable audit'
      using errcode = '42501';
  end if;
  if p_session_id is null then
    raise exception 'Session id is required' using errcode = '22023';
  end if;
  return query
    select a.id,a.action,a.old_starts_at,a.old_ends_at,a.new_starts_at,a.new_ends_at,
           a.old_room_label,a.new_room_label,a.reason,a.changed_at
      from public.institute_timetable_session_audit_v2 a
     where a.session_id = p_session_id
     order by a.changed_at desc,a.id desc
     limit greatest(1,least(coalesce(p_limit,100),200));
end;
$function$;

revoke all on function public.institute_update_group_session_v2(uuid,timestamptz,timestamptz,text)
  from public,anon;
revoke all on function public.institute_cancel_group_session_v2(uuid,text) from public,anon;
revoke all on function public.institute_list_group_session_audit_v2(uuid,integer) from public,anon;
grant execute on function public.institute_update_group_session_v2(uuid,timestamptz,timestamptz,text)
  to authenticated;
grant execute on function public.institute_cancel_group_session_v2(uuid,text) to authenticated;
grant execute on function public.institute_list_group_session_audit_v2(uuid,integer) to authenticated;

-- The audit is append-only to client roles: no direct table grants or write RPC.
-- The lifecycle RPCs write the audit row in the same transaction as the change.
-- Isolated pgTAP and concurrency tests are intentionally deferred to the later
-- project-wide test phase requested by the project owner.
rollback;

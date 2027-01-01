-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Append-only teacher-note audit, archive, and tightly scoped read RPCs.
-- Depends on institute_teacher_notes and canonical memberships/teacher mapping.

begin;

create table public.institute_teacher_note_audit_v2 (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.institute_teacher_notes(id) on delete restrict,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('created','updated','archived')),
  old_text text,
  new_text text,
  old_visibility text,
  new_visibility text,
  reason text,
  changed_at timestamptz not null default statement_timestamp()
);
create index institute_teacher_note_audit_note_idx
  on public.institute_teacher_note_audit_v2(note_id,changed_at desc);
alter table public.institute_teacher_note_audit_v2 enable row level security;
revoke all on public.institute_teacher_note_audit_v2 from public,anon,authenticated;

create or replace function public.institute_archive_teacher_note_v2(
  p_note_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_note public.institute_teacher_notes%rowtype;
  v_assignment public.institute_student_subjects%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'Archive reason is required' using errcode = '22023';
  end if;

  select * into v_note from public.institute_teacher_notes
   where id = p_note_id and archived_at is null
   for update;
  if not found then
    raise exception 'Active note not found';
  end if;
  select * into v_assignment from public.institute_student_subjects
   where id = v_note.student_subject_id;

  if not (select public.is_institute_admin()) and not (
    v_assignment.status = 'active'
    and v_assignment.valid_to is null
    and exists (
      select 1 from public.institute_teacher_accounts a
       join public.institute_teachers t on t.id = a.teacher_id
      where a.user_id = v_actor and a.is_active and t.is_active
        and a.teacher_id = v_assignment.teacher_id
        and exists (
          select 1 from public.institute_memberships tm
           where tm.user_id = v_actor and tm.teacher_id = a.teacher_id
             and tm.membership_type = 'teacher' and tm.status = 'approved'
        )
    )
  ) then
    raise exception 'Only the currently assigned approved teacher or manager may archive this note'
      using errcode = '42501';
  end if;

  insert into public.institute_teacher_note_audit_v2 (
    note_id,actor_user_id,action,old_text,old_visibility,reason
  ) values (
    v_note.id,v_actor,'archived',v_note.note_text,v_note.visibility,left(btrim(p_reason),1000)
  );

  update public.institute_teacher_notes
     set archived_at = statement_timestamp(),
         updated_by = v_actor,
         updated_at = statement_timestamp()
   where id = v_note.id;
end;
$function$;

create or replace function public.institute_list_student_notes_v2(
  p_student_membership_id uuid
)
returns table (
  note_id uuid,
  subject_name text,
  note_text text,
  created_at timestamptz,
  visibility text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_is_manager boolean;
  v_is_student boolean;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  v_is_manager := (select public.is_institute_admin());

  select exists (
    select 1 from public.institute_memberships m
     where m.id = p_student_membership_id
       and m.user_id = v_actor
       and m.membership_type = 'student'
       and m.status = 'approved'
  ) into v_is_student;

  if not v_is_manager and not v_is_student and not exists (
    select 1
      from public.institute_guardian_student_links gl
      join public.institute_memberships gm on gm.id = gl.guardian_membership_id
     where gl.student_membership_id = p_student_membership_id
       and gl.status = 'verified' and gl.valid_to is null
       and gm.user_id = v_actor and gm.membership_type = 'guardian'
       and gm.status = 'approved'
  ) then
    raise exception 'No permission to view these notes' using errcode = '42501';
  end if;

  return query
  select n.id, sub.subject_name, n.note_text, n.created_at, n.visibility
    from public.institute_teacher_notes n
    join public.institute_student_subjects ss on ss.id = n.student_subject_id
    join public.institute_subjects sub on sub.id = ss.subject_id
   where n.student_membership_id = p_student_membership_id
     and n.archived_at is null
     and (
       v_is_manager
       or n.visibility = 'student_and_verified_guardian'
     )
   order by n.created_at desc;
end;
$function$;

revoke all on function public.institute_archive_teacher_note_v2(uuid,text)
  from public,anon;
grant execute on function public.institute_archive_teacher_note_v2(uuid,text)
  to authenticated;
revoke all on function public.institute_list_student_notes_v2(uuid)
  from public,anon;
grant execute on function public.institute_list_student_notes_v2(uuid)
  to authenticated;


-- Manager-only append-only audit reader. It returns audit fields only and never
-- grants direct table access. A NULL note id lists the latest audit events.
create or replace function public.institute_list_teacher_note_audit_v2(
  p_note_id uuid default null,
  p_limit integer default 100
)
returns table (
  audit_id uuid,
  note_id uuid,
  actor_user_id uuid,
  action text,
  old_text text,
  new_text text,
  old_visibility text,
  new_visibility text,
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
    raise exception 'Only institute manager may view teacher-note audit'
      using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'Audit limit must be between 1 and 500'
      using errcode = '22023';
  end if;

  return query
  select a.id, a.note_id, a.actor_user_id, a.action,
         a.old_text, a.new_text, a.old_visibility, a.new_visibility,
         a.reason, a.changed_at
    from public.institute_teacher_note_audit_v2 a
   where p_note_id is null or a.note_id = p_note_id
   order by a.changed_at desc, a.id desc
   limit p_limit;
end;
$function$;

revoke all on function public.institute_list_teacher_note_audit_v2(uuid,integer)
  from public,anon;
grant execute on function public.institute_list_teacher_note_audit_v2(uuid,integer)
  to authenticated;

-- The save-note RPC must be updated to append created/updated audit rows.
-- This read RPC intentionally returns no private manager_only notes to students
-- or guardians; managers can see both. Teacher-private read is not yet exposed.
-- Add tests for guardian link revocation racing with reads and note visibility.
rollback;

-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Replacement for institute_save_teacher_note in
-- docs/sql/institute-timetable-notes-rpcs-review.sql.
-- Requires institute_teacher_note_audit_v2 from
-- docs/sql/institute-teacher-notes-audit-read-v2-review.sql.

begin;

create or replace function public.institute_save_teacher_note_v2(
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
  v_note public.institute_teacher_notes%rowtype;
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

  select * into v_assignment
    from public.institute_student_subjects
   where id = p_student_subject_id
     and membership_id = p_student_membership_id
     and status = 'active'
     and valid_to is null
   for update;
  if not found then
    raise exception 'Current student-subject assignment not found';
  end if;

  if not (select public.is_institute_admin()) and not exists (
    select 1
      from public.institute_teacher_accounts a
      join public.institute_teachers t on t.id = a.teacher_id
     where a.user_id = v_actor and a.is_active and t.is_active
       and a.teacher_id = v_assignment.teacher_id
       and exists (
         select 1 from public.institute_memberships tm
          where tm.user_id = v_actor and tm.teacher_id = a.teacher_id
            and tm.membership_type = 'teacher' and tm.status = 'approved'
       )
  ) then
    raise exception 'Only the currently assigned teacher or institute manager may manage this note'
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

    insert into public.institute_teacher_note_audit_v2 (
      note_id,actor_user_id,action,new_text,new_visibility
    ) values (
      v_note_id,v_actor,'created',btrim(p_note_text),p_visibility
    );
  else
    select * into v_note
      from public.institute_teacher_notes
     where id = p_note_id
       and student_subject_id = p_student_subject_id
       and student_membership_id = p_student_membership_id
       and archived_at is null
     for update;
    if not found then
      raise exception 'Active note for this assignment not found';
    end if;

    update public.institute_teacher_notes
       set note_text = btrim(p_note_text),
           visibility = p_visibility,
           updated_by = v_actor,
           updated_at = statement_timestamp()
     where id = v_note.id
     returning id into v_note_id;

    insert into public.institute_teacher_note_audit_v2 (
      note_id,actor_user_id,action,old_text,new_text,old_visibility,new_visibility
    ) values (
      v_note_id,v_actor,'updated',v_note.note_text,btrim(p_note_text),
      v_note.visibility,p_visibility
    );
  end if;

  return v_note_id;
end;
$function$;

revoke all on function public.institute_save_teacher_note_v2(uuid,uuid,uuid,text,text)
  from public,anon;
grant execute on function public.institute_save_teacher_note_v2(uuid,uuid,uuid,text,text)
  to authenticated;

-- Audit insert and note write share the same transaction. Any audit failure
-- rolls back the note change. No direct client write grant is introduced.
-- Still required: manager-only audit-read RPC and isolated role/visibility tests.
rollback;

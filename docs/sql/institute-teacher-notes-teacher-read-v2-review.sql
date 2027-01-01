-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Role-scoped teacher note reader: manager sees all active notes; a teacher
-- sees notes only for their current active student-subject assignments.
-- Student/guardian reads remain in institute_list_student_notes_v2.

begin;

create or replace function public.institute_list_teacher_notes_v2(
  p_student_membership_id uuid default null,
  p_limit integer default 100
)
returns table (
  note_id uuid,
  student_membership_id uuid,
  student_subject_id uuid,
  subject_name text,
  note_text text,
  visibility text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_is_manager boolean;
  v_is_active_teacher boolean;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'Note limit must be between 1 and 500'
      using errcode = '22023';
  end if;

  v_is_manager := (select public.is_institute_admin());
  select exists (
    select 1
      from public.institute_teacher_accounts a
      join public.institute_teachers t on t.id = a.teacher_id
     where a.user_id = v_actor and a.is_active and t.is_active
       and exists (
         select 1 from public.institute_memberships tm
          where tm.user_id = v_actor and tm.teacher_id = a.teacher_id
            and tm.membership_type = 'teacher' and tm.status = 'approved'
       )
  ) into v_is_active_teacher;

  if not v_is_manager and not v_is_active_teacher then
    raise exception 'Only an active assigned teacher or institute manager may view teacher notes'
      using errcode = '42501';
  end if;

  return query
  select n.id, n.student_membership_id, n.student_subject_id,
         sub.subject_name, n.note_text, n.visibility,
         n.created_at, n.updated_at
    from public.institute_teacher_notes n
    join public.institute_student_subjects ss
      on ss.id = n.student_subject_id
    join public.institute_subjects sub
      on sub.id = ss.subject_id
   where n.archived_at is null
     and (p_student_membership_id is null
          or n.student_membership_id = p_student_membership_id)
     and (
       v_is_manager
       or (
         ss.status = 'active' and ss.valid_to is null
         and exists (
           select 1
             from public.institute_teacher_accounts a
             join public.institute_teachers t
               on t.id = a.teacher_id and t.is_active
            where a.user_id = v_actor and a.is_active
              and a.teacher_id = ss.teacher_id
              and exists (
                select 1 from public.institute_memberships tm
                 where tm.user_id = v_actor and tm.teacher_id = a.teacher_id
                   and tm.membership_type = 'teacher' and tm.status = 'approved'
              )
         )
       )
     )
   order by n.updated_at desc, n.id desc
   limit p_limit;
end;
$function$;

revoke all on function public.institute_list_teacher_notes_v2(uuid,integer)
  from public,anon;
grant execute on function public.institute_list_teacher_notes_v2(uuid,integer)
  to authenticated;

-- Teacher results include manager_only notes only for the teacher who owns
-- the current active assignment. Former teachers lose access after transfer.
-- Manager may review active notes across assignments. Students/guardians must
-- use institute_list_student_notes_v2, which excludes manager_only notes.
-- No contact, guardian, application, or finance fields are returned.
-- Test transfer, teacher deactivation, unrelated teacher, and manager access.
rollback;

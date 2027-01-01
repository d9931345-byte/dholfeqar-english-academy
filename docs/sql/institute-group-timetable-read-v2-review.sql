-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Least-privilege timetable read RPC for manager, assigned teacher,
-- enrolled student, and verified guardian.
-- Depends on timetable v2, class/subject/teacher catalogue, canonical
-- memberships, teacher-account mapping, and verified guardian links.

begin;

create or replace function public.institute_list_timetable_v2(
  p_from_date date,
  p_to_date date,
  p_class_id uuid default null,
  p_student_membership_id uuid default null
)
returns table (
  session_id uuid,
  academic_year text,
  class_id uuid,
  class_name text,
  stage text,
  gender text,
  branch text,
  subject_name text,
  teacher_name text,
  session_date date,
  starts_at timestamptz,
  ends_at timestamptz,
  room_label text,
  session_status text,
  roster_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_is_manager boolean;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_from_date is null or p_to_date is null
     or p_to_date < p_from_date
     or p_to_date > p_from_date + 92 then
    raise exception 'Date range must be valid and no longer than 93 days'
      using errcode = '22023';
  end if;

  v_is_manager := (select public.is_institute_admin());

  return query
  select s.id, s.academic_year, s.class_id, c.class_name, c.stage, c.gender, c.branch,
         sub.subject_name, t.full_name, s.session_date, s.starts_at, s.ends_at,
         s.room_label, s.session_status,
         (select count(*)::integer
            from public.institute_timetable_session_students_v2 rs
           where rs.session_id = s.id)
    from public.institute_timetable_sessions_v2 s
    join public.institute_classes c on c.id = s.class_id
    join public.institute_subjects sub on sub.id = s.subject_id
    join public.institute_teachers t on t.id = s.teacher_id
   where s.session_date between p_from_date and p_to_date
     and (p_class_id is null or s.class_id = p_class_id)
     and (p_student_membership_id is null or exists (
       select 1 from public.institute_timetable_session_students_v2 selected_roster
        where selected_roster.session_id = s.id
          and selected_roster.student_membership_id = p_student_membership_id
     ))
     and (
       v_is_manager
       or exists (
         select 1
           from public.institute_teacher_accounts a
          join public.institute_teachers at on at.id = a.teacher_id and at.is_active
          where a.user_id = v_actor and a.is_active
            and a.teacher_id = s.teacher_id
            and exists (
              select 1 from public.institute_memberships tm
               where tm.user_id = v_actor and tm.teacher_id = a.teacher_id
                 and tm.membership_type = 'teacher' and tm.status = 'approved'
            )
       )
       or exists (
         select 1
           from public.institute_timetable_session_students_v2 rs
           join public.institute_memberships sm
             on sm.id = rs.student_membership_id
          where rs.session_id = s.id
            and sm.user_id = v_actor
            and sm.membership_type = 'student'
            and sm.status = 'approved'
       )
       or exists (
         select 1
           from public.institute_timetable_session_students_v2 rs
           join public.institute_guardian_student_links gl
             on gl.student_membership_id = rs.student_membership_id
            and gl.status = 'verified' and gl.valid_to is null
           join public.institute_memberships gm
             on gm.id = gl.guardian_membership_id
          where rs.session_id = s.id
            and gm.user_id = v_actor
            and gm.membership_type = 'guardian'
            and gm.status = 'approved'
       )
     )
   order by s.session_date, s.starts_at, c.class_name, sub.subject_name;
end;
$function$;

revoke all on function public.institute_list_timetable_v2(date,date,uuid,uuid)
  from public, anon;
grant execute on function public.institute_list_timetable_v2(date,date,uuid,uuid)
  to authenticated;

-- Security notes:
-- * The manager can read all sessions in the requested bounded date window.
-- * Teachers can read only sessions assigned to their active teacher account.
-- * Students can read only sessions whose immutable roster includes their
--   approved student membership.
-- * Guardians can read only sessions for rostered students with a current
--   verified guardian link and approved guardian membership.
-- * This RPC returns no phone, address, guardian, payment, or private note data.
-- * Test role isolation, expired/revoked guardian links, suspended memberships,
--   teacher deactivation, class filters, and maximum date range in isolation.

rollback;

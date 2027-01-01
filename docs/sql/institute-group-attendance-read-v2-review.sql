-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Role-scoped attendance read RPC aligned to the immutable timetable v2 roster.
-- Does not expose teacher notes or audit data to students/guardians.

begin;

create or replace function public.institute_list_group_attendance_v2(
  p_from_date date,
  p_to_date date,
  p_class_id uuid default null,
  p_student_membership_id uuid default null
)
returns table (
  session_id uuid,
  student_membership_id uuid,
  session_date date,
  starts_at timestamptz,
  ends_at timestamptz,
  class_name text,
  subject_name text,
  teacher_name text,
  attendance_status text,
  marked_at timestamptz,
  attendance_record_id uuid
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
  select s.id, r.student_membership_id, s.session_date,
         s.starts_at, s.ends_at, c.class_name, sub.subject_name,
         t.full_name, ar.attendance_status, ar.marked_at, ar.id
    from public.institute_timetable_sessions_v2 s
    join public.institute_timetable_session_students_v2 r
      on r.session_id = s.id
    join public.institute_classes c on c.id = s.class_id
    join public.institute_subjects sub on sub.id = s.subject_id
    join public.institute_teachers t on t.id = s.teacher_id
    left join public.institute_attendance_records ar
      on ar.session_id = s.id
     and ar.student_membership_id = r.student_membership_id
   where s.session_date between p_from_date and p_to_date
     and (p_class_id is null or s.class_id = p_class_id)
     and (p_student_membership_id is null
          or r.student_membership_id = p_student_membership_id)
     and (
       v_is_manager
       or (
         exists (
           select 1 from public.institute_memberships sm
            where sm.id = r.student_membership_id
              and sm.membership_type = 'student'
              and sm.status = 'approved'
         )
         and (
           exists (
             select 1
               from public.institute_teacher_accounts a
               join public.institute_teachers at
                 on at.id = a.teacher_id and at.is_active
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
               from public.institute_memberships sm
              where sm.id = r.student_membership_id
                and sm.user_id = v_actor
                and sm.membership_type = 'student'
                and sm.status = 'approved'
           )
           or exists (
             select 1
               from public.institute_guardian_student_links gl
               join public.institute_memberships gm
                 on gm.id = gl.guardian_membership_id
              where gl.student_membership_id = r.student_membership_id
                and gl.status = 'verified' and gl.valid_to is null
                and gm.user_id = v_actor
                and gm.membership_type = 'guardian'
                and gm.status = 'approved'
           )
         )
       )
     )
   order by s.session_date, s.starts_at, c.class_name, sub.subject_name,
            r.student_membership_id;
end;
$function$;

revoke all on function public.institute_list_group_attendance_v2(date,date,uuid,uuid)
  from public,anon;
grant execute on function public.institute_list_group_attendance_v2(date,date,uuid,uuid)
  to authenticated;

-- Manager: all students/attendance in the bounded date range.
-- Teacher: only sessions assigned to the teacher's active account.
-- Student: only their own roster rows.
-- Guardian: only current verified links to approved guardian membership.
-- The RPC returns no student names/contact fields; the UI must join the safe
-- roster projection after separate authorization rather than query applications.
-- Missing attendance is represented by NULL status, not silently as absent.
-- attendance_record_id is returned only for existing records so an authorized
-- teacher can submit a reasoned correction through the dedicated correction RPC.
-- Test revoked links, suspended memberships, teacher deactivation, and
-- student A/B isolation in an isolated PostgreSQL environment.

rollback;

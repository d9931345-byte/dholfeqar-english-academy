-- Fixed six-section institute model: subject/teacher assignments no longer require classes.
create or replace function public.institute_assign_student_subjects_v1(
  p_membership_id uuid,
  p_subject_assignments jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_membership public.institute_memberships%rowtype;
  v_application public.institute_applications%rowtype;
  v_item jsonb;
  v_subject public.institute_subjects%rowtype;
  v_teacher public.institute_teachers%rowtype;
  v_now timestamptz := now();
begin
  if (select auth.uid()) is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may assign student subjects' using errcode='42501';
  end if;
  if jsonb_typeof(p_subject_assignments) is distinct from 'array'
     or jsonb_array_length(p_subject_assignments) not between 1 and 7 then
    raise exception 'A complete subject and teacher assignment is required';
  end if;

  select * into v_membership
    from public.institute_memberships
   where id=p_membership_id and membership_type='student' and status='approved'
   for update;
  if not found then raise exception 'Approved student membership not found'; end if;

  select * into v_application
    from public.institute_applications
   where id=v_membership.application_id;
  if not found or v_application.status <> 'approved' then
    raise exception 'The linked application is not approved';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_subject_assignments) e(value)
    group by value->>'subject_id' having count(*) > 1
  ) then raise exception 'Duplicate subject assignment'; end if;

  if jsonb_array_length(p_subject_assignments) <>
     jsonb_array_length(coalesce(v_application.subject_choices,'[]'::jsonb)) then
    raise exception 'Every selected subject must be assigned exactly once';
  end if;

  for v_item in select value from jsonb_array_elements(p_subject_assignments)
  loop
    if not (v_item ? 'subject_id' and v_item ? 'teacher_id') then
      raise exception 'Each assignment requires subject_id and teacher_id';
    end if;
    select * into v_subject from public.institute_subjects
     where id=(v_item->>'subject_id')::uuid
       and stage=v_application.stage and is_active;
    if not found then raise exception 'Subject is not active for this student stage'; end if;
    if not exists (
      select 1 from jsonb_array_elements(v_application.subject_choices) c(value)
       where value->>'subject'=v_subject.subject_name
    ) then raise exception 'Assigned subject was not selected in the application'; end if;

    select * into v_teacher from public.institute_teachers
     where id=(v_item->>'teacher_id')::uuid
       and subject=v_subject.subject_name and is_active
       and exists (
         select 1 from public.institute_teacher_accounts ta
         join public.institute_memberships tm
           on tm.teacher_id=ta.teacher_id and tm.user_id=ta.user_id
          and tm.membership_type='teacher' and tm.status='approved'
          and tm.academic_year=v_membership.academic_year
         where ta.teacher_id=public.institute_teachers.id and ta.is_active
       );
    if not found then raise exception 'Selected teacher is not active for this subject'; end if;
  end loop;

  if exists (
    select 1 from jsonb_array_elements(v_application.subject_choices) c(value)
    where not exists (
      select 1 from jsonb_array_elements(p_subject_assignments) a(value)
      join public.institute_subjects s on s.id=(a.value->>'subject_id')::uuid
      where s.subject_name=c.value->>'subject' and s.stage=v_application.stage
    )
  ) then raise exception 'A selected subject is missing from the new assignment'; end if;

  update public.institute_student_subjects
     set valid_to=v_now,status='completed'
   where membership_id=p_membership_id and valid_to is null and status='active';

  for v_item in select value from jsonb_array_elements(p_subject_assignments)
  loop
    insert into public.institute_student_subjects
      (membership_id,subject_id,teacher_id,valid_from,assigned_by)
    values (p_membership_id,(v_item->>'subject_id')::uuid,
      (v_item->>'teacher_id')::uuid,v_now,(select auth.uid()));
  end loop;
end;
$function$;

revoke all on function public.institute_assign_student_subjects_v1(uuid,jsonb) from public;
grant execute on function public.institute_assign_student_subjects_v1(uuid,jsonb) to authenticated;

create or replace function public.institute_get_teacher_dashboard_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_teacher_id uuid;
  v_teacher jsonb;
  v_students jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select a.teacher_id into v_teacher_id
    from public.institute_teacher_accounts a
    join public.institute_teachers t on t.id=a.teacher_id
   where a.user_id=(select auth.uid()) and a.is_active=true and t.is_active=true;
  if v_teacher_id is null then
    raise exception 'Active teacher account not found' using errcode='42501';
  end if;

  select jsonb_build_object('id',t.id,'full_name',t.full_name,
    'subject',t.subject,'is_active',t.is_active)
    into v_teacher
    from public.institute_teachers t where t.id=v_teacher_id;

  select coalesce(jsonb_agg(x.student order by x.student->>'student_name'),'[]'::jsonb)
    into v_students
    from (
      select distinct jsonb_build_object(
        'membership_id',m.id,'application_id',app.id,
        'student_name',app.student_name,'school_name',app.school_name,
        'stage',app.stage,'gender',app.gender,'branch',app.branch,
        'student_phone',app.student_phone,'academic_year',m.academic_year,
        'class_name',null
      ) as student
      from public.institute_student_subjects ss
      join public.institute_memberships m
        on m.id=ss.membership_id and m.membership_type='student' and m.status='approved'
      join public.institute_applications app on app.id=m.application_id
      where ss.teacher_id=v_teacher_id and ss.valid_to is null and ss.status='active'
    ) x;

  return jsonb_build_object('teacher',v_teacher,'students',v_students);
end;
$function$;
revoke all on function public.institute_get_teacher_dashboard_v1() from public;
grant execute on function public.institute_get_teacher_dashboard_v1() to authenticated;

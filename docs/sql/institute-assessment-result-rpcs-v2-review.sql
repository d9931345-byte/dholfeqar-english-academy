-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Assessment lifecycle and audited result entry/correction.
-- Uses *_proposed table names from institute-assessments-results-review.sql.

begin;

create or replace function public.institute_save_assessment_v2(
  p_assessment_id uuid,
  p_student_subject_id uuid,
  p_title text,
  p_type text,
  p_date date,
  p_max_score numeric,
  p_instructions text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_assignment public.institute_student_subjects%rowtype;
  v_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_title,'')),'') is null
     or char_length(btrim(p_title)) > 160
     or p_type not in ('monthly_exam','midterm_exam','final_exam','quiz','homework','oral','participation','other')
     or p_date is null or p_max_score is null or p_max_score <= 0 then
    raise exception 'Invalid assessment details' using errcode = '22023';
  end if;

  select * into v_assignment from public.institute_student_subjects
   where id = p_student_subject_id for update;
  if not found then
    raise exception 'Student-subject assignment not found';
  end if;
  if not (select public.is_institute_admin()) and not exists (
    select 1 from public.institute_teacher_accounts a
     join public.institute_teachers t on t.id = a.teacher_id
    where a.user_id = v_actor and a.is_active and t.is_active
      and a.teacher_id = v_assignment.teacher_id
  ) then
    raise exception 'Only assigned teacher or manager may manage this assessment'
      using errcode = '42501';
  end if;

  if p_assessment_id is null then
    insert into public.institute_assessments_proposed (
      student_subject_id,assessment_title,assessment_type,assessment_date,
      max_score,instructions,status,created_by
    ) values (
      p_student_subject_id,btrim(p_title),p_type,p_date,p_max_score,
      nullif(left(btrim(coalesce(p_instructions,'')),2000),''),'draft',v_actor
    ) returning id into v_id;
  else
    update public.institute_assessments_proposed
       set assessment_title = btrim(p_title),
           assessment_type = p_type,
           assessment_date = p_date,
           max_score = p_max_score,
           instructions = nullif(left(btrim(coalesce(p_instructions,'')),2000),''),
           updated_at = statement_timestamp()
     where id = p_assessment_id
       and student_subject_id = p_student_subject_id
       and status = 'draft'
     returning id into v_id;
    if v_id is null then
      raise exception 'Only a draft assessment can be edited';
    end if;
  end if;
  return v_id;
end;
$function$;

create or replace function public.institute_publish_assessment_v2(p_assessment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_assessment public.institute_assessments_proposed%rowtype;
  v_assignment public.institute_student_subjects%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into v_assessment from public.institute_assessments_proposed
   where id = p_assessment_id for update;
  if not found or v_assessment.status <> 'draft' then
    raise exception 'Draft assessment not found';
  end if;
  select * into v_assignment from public.institute_student_subjects
   where id = v_assessment.student_subject_id;
  if not (select public.is_institute_admin()) and not exists (
    select 1 from public.institute_teacher_accounts a
     join public.institute_teachers t on t.id = a.teacher_id
    where a.user_id = v_actor and a.is_active and t.is_active
      and a.teacher_id = v_assignment.teacher_id
  ) then
    raise exception 'Only assigned teacher or manager may publish'
      using errcode = '42501';
  end if;
  update public.institute_assessments_proposed
     set status = 'published',published_at = statement_timestamp(),
         updated_at = statement_timestamp()
   where id = p_assessment_id;
end;
$function$;

create or replace function public.institute_grade_student_result_v2(
  p_assessment_id uuid,
  p_student_membership_id uuid,
  p_score numeric,
  p_feedback text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_assessment public.institute_assessments_proposed%rowtype;
  v_assignment public.institute_student_subjects%rowtype;
  v_result_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into v_assessment from public.institute_assessments_proposed
   where id = p_assessment_id and status = 'published' for update;
  if not found then
    raise exception 'Published assessment not found';
  end if;
  if p_score is null or p_score < 0 or p_score > v_assessment.max_score then
    raise exception 'Score must be between zero and the maximum score' using errcode = '22023';
  end if;
  select * into v_assignment from public.institute_student_subjects
   where id = v_assessment.student_subject_id
     and membership_id = p_student_membership_id
     and valid_from <= (v_assessment.assessment_date::timestamp at time zone 'Asia/Baghdad')
     and (valid_to is null or valid_to > (v_assessment.assessment_date::timestamp at time zone 'Asia/Baghdad'));
  if not found then
    raise exception 'Student was not assigned to this subject on assessment date';
  end if;
  if not (select public.is_institute_admin()) and not exists (
    select 1 from public.institute_teacher_accounts a
     join public.institute_teachers t on t.id = a.teacher_id
    where a.user_id = v_actor and a.is_active and t.is_active
      and a.teacher_id = v_assignment.teacher_id
  ) then
    raise exception 'Only assigned teacher or manager may grade this result'
      using errcode = '42501';
  end if;

  insert into public.institute_student_results_proposed (
    assessment_id,student_membership_id,result_status,score,
    teacher_feedback,graded_by,graded_at
  ) values (
    p_assessment_id,p_student_membership_id,'graded',p_score,
    nullif(left(btrim(coalesce(p_feedback,'')),2000),''),v_actor,statement_timestamp()
  )
  on conflict (assessment_id,student_membership_id) do nothing
  returning id into v_result_id;

  if v_result_id is null then
    raise exception 'A result already exists; use the audited correction workflow';
  end if;
  return v_result_id;
end;
$function$;

create or replace function public.institute_correct_student_result_v2(
  p_result_id uuid,
  p_new_score numeric,
  p_reason text,
  p_feedback text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_result public.institute_student_results_proposed%rowtype;
  v_assessment public.institute_assessments_proposed%rowtype;
  v_assignment public.institute_student_subjects%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'Correction reason is required' using errcode = '22023';
  end if;
  select * into v_result from public.institute_student_results_proposed
   where id = p_result_id for update;
  if not found or v_result.result_status <> 'graded' then
    raise exception 'Graded result not found';
  end if;
  select * into v_assessment from public.institute_assessments_proposed
   where id = v_result.assessment_id;
  select * into v_assignment from public.institute_student_subjects
   where id = v_assessment.student_subject_id
     and membership_id = v_result.student_membership_id;

  if p_new_score is null or p_new_score < 0 or p_new_score > v_assessment.max_score then
    raise exception 'Score must be between zero and the maximum score' using errcode = '22023';
  end if;
  if not (select public.is_institute_admin()) and not exists (
    select 1 from public.institute_teacher_accounts a
     join public.institute_teachers t on t.id = a.teacher_id
    where a.user_id = v_actor and a.is_active and t.is_active
      and a.teacher_id = v_assignment.teacher_id
  ) then
    raise exception 'Only assigned teacher or manager may correct this result'
      using errcode = '42501';
  end if;

  insert into public.institute_result_change_audit_proposed (
    result_id,actor_user_id,old_status,new_status,old_score,new_score,reason
  ) values (
    v_result.id,v_actor,v_result.result_status,'graded',
    v_result.score,p_new_score,left(btrim(p_reason),1000)
  );

  update public.institute_student_results_proposed
     set score = p_new_score,
         teacher_feedback = nullif(left(btrim(coalesce(p_feedback,'')),2000),''),
         graded_by = v_actor,
         graded_at = statement_timestamp(),
         updated_at = statement_timestamp()
   where id = v_result.id;
end;
$function$;

revoke all on function public.institute_save_assessment_v2(uuid,uuid,text,text,date,numeric,text)
  from public,anon;
grant execute on function public.institute_save_assessment_v2(uuid,uuid,text,text,date,numeric,text)
  to authenticated;
revoke all on function public.institute_publish_assessment_v2(uuid)
  from public,anon;
grant execute on function public.institute_publish_assessment_v2(uuid)
  to authenticated;
revoke all on function public.institute_grade_student_result_v2(uuid,uuid,numeric,text)
  from public,anon;
grant execute on function public.institute_grade_student_result_v2(uuid,uuid,numeric,text)
  to authenticated;
revoke all on function public.institute_correct_student_result_v2(uuid,numeric,text,text)
  from public,anon;
grant execute on function public.institute_correct_student_result_v2(uuid,numeric,text,text)
  to authenticated;

-- Still required: mark absent/excused, close/cancel assessment, read models,
-- teacher feedback privacy rules, audit read view, and isolated role tests.
rollback;

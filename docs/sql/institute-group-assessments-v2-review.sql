-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Group/class assessment v2 schema and lifecycle RPCs.
-- Daily and monthly paper exams are teacher-managed: assigned teachers enter marks
-- after correcting physical papers; this schema is not an online exam engine.
-- Depends on canonical memberships, academic organization, and teacher accounts.
-- This is a standalone review artifact; consolidate dependencies before release.

begin;

create table public.institute_assessments_v2 (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null,
  class_id uuid not null references public.institute_classes(id) on delete restrict,
  subject_id uuid not null references public.institute_subjects(id) on delete restrict,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  assessment_type text not null check (assessment_type in
    ('daily_exam','monthly_exam','midterm_exam','final_exam','quiz','homework','oral','participation','other')),
  assessment_date date not null,
  max_score numeric(7,2) not null check (max_score > 0),
  instructions text,
  assessment_mode text not null default 'paper_in_person'
    check (assessment_mode in ('paper_in_person','online')),
  room_label text check (room_label is null or char_length(btrim(room_label)) <= 80),
  status text not null default 'draft' check (status in ('draft','published','closed','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  published_by uuid references auth.users(id) on delete restrict,
  published_at timestamptz,
  closed_by uuid references auth.users(id) on delete restrict,
  closed_at timestamptz,
  cancelled_by uuid references auth.users(id) on delete restrict,
  cancelled_at timestamptz,
  cancellation_reason text,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  check ((status = 'published' and published_at is not null) or status <> 'published'),
  check ((status = 'closed' and closed_at is not null) or status <> 'closed'),
  check ((status = 'cancelled' and cancelled_at is not null
          and cancellation_reason is not null) or status <> 'cancelled')
);
create index institute_assessments_v2_class_date_idx
  on public.institute_assessments_v2(class_id,assessment_date desc);
create index institute_assessments_v2_teacher_date_idx
  on public.institute_assessments_v2(teacher_id,assessment_date desc);

-- Immutable publication-time roster and teacher-of-record assignment snapshot.
create table public.institute_assessment_roster_v2 (
  assessment_id uuid not null references public.institute_assessments_v2(id) on delete restrict,
  student_membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  student_subject_assignment_id uuid not null references public.institute_student_subjects(id) on delete restrict,
  added_at timestamptz not null default statement_timestamp(),
  primary key (assessment_id,student_membership_id),
  unique (assessment_id,student_subject_assignment_id)
);

-- Exam-sitting attendance is separate from lesson attendance and result grading.
create table public.institute_assessment_attendance_v2 (
  assessment_id uuid not null references public.institute_assessments_v2(id) on delete restrict,
  student_membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  attendance_status text not null default 'unmarked'
    check (attendance_status in ('unmarked','present','absent','excused')),
  marked_by uuid references auth.users(id) on delete restrict,
  marked_at timestamptz,
  note text check (note is null or char_length(note) <= 500),
  primary key (assessment_id,student_membership_id),
  check ((attendance_status='unmarked' and marked_by is null and marked_at is null)
      or (attendance_status<>'unmarked' and marked_by is not null and marked_at is not null))
);

create table public.institute_assessment_results_v2 (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.institute_assessments_v2(id) on delete restrict,
  student_membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  result_status text not null default 'pending'
    check (result_status in ('pending','graded','absent','excused')),
  score numeric(7,2),
  teacher_feedback text,
  feedback_visibility text not null default 'private'
    check (feedback_visibility in ('private','student_and_guardian')),
  graded_by uuid references auth.users(id) on delete restrict,
  graded_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (assessment_id,student_membership_id),
  check (
    (result_status = 'graded' and score is not null and score >= 0
      and graded_by is not null and graded_at is not null)
    or (result_status <> 'graded' and score is null)
  )
);
create index institute_assessment_results_v2_student_idx
  on public.institute_assessment_results_v2(student_membership_id,updated_at desc);

create table public.institute_assessment_result_audit_v2 (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references public.institute_assessment_results_v2(id) on delete restrict,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  old_status text not null,
  new_status text not null,
  old_score numeric(7,2),
  new_score numeric(7,2),
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  changed_at timestamptz not null default statement_timestamp()
);
create index institute_assessment_result_audit_v2_result_idx
  on public.institute_assessment_result_audit_v2(result_id,changed_at desc);

alter table public.institute_assessments_v2 enable row level security;
alter table public.institute_assessment_roster_v2 enable row level security;
alter table public.institute_assessment_attendance_v2 enable row level security;
alter table public.institute_assessment_results_v2 enable row level security;
alter table public.institute_assessment_result_audit_v2 enable row level security;
revoke all on public.institute_assessments_v2,public.institute_assessment_roster_v2,
  public.institute_assessment_attendance_v2,public.institute_assessment_results_v2,public.institute_assessment_result_audit_v2
  from public,anon,authenticated;

-- Shared authorization helper: teacher identity must be active and match.
create function public.institute_assessment_actor_can_manage_v2(
  p_actor uuid,p_teacher_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select (select public.is_institute_admin())
    or exists (
      select 1 from public.institute_teacher_accounts a
      join public.institute_teachers t on t.id = a.teacher_id
      where a.user_id = p_actor and a.is_active and t.is_active
        and a.teacher_id = p_teacher_id
        and exists (
          select 1
            from public.institute_memberships tm
           where tm.user_id = p_actor
             and tm.teacher_id = p_teacher_id
             and tm.membership_type = 'teacher'
             and tm.status = 'approved'
        )
    );
$function$;
revoke all on function public.institute_assessment_actor_can_manage_v2(uuid,uuid)
  from public,anon,authenticated;

create function public.institute_save_group_assessment_v2(
  p_assessment_id uuid,p_academic_year text,p_class_id uuid,p_subject_id uuid,
  p_teacher_id uuid,p_title text,p_type text,p_date date,p_max_score numeric,
  p_instructions text default null,p_assessment_mode text default 'paper_in_person',p_room_label text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_class public.institute_classes%rowtype;
  v_subject public.institute_subjects%rowtype;
  v_teacher public.institute_teachers%rowtype;
  v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_title,'')),'') is null or char_length(btrim(p_title))>160
     or p_type is null or p_type not in ('daily_exam','monthly_exam','midterm_exam','final_exam','quiz','homework','oral','participation','other')
     or p_date is null or p_max_score is null or p_max_score<=0
     or char_length(coalesce(p_instructions,''))>2000
     or p_assessment_mode is null or p_assessment_mode not in ('paper_in_person','online')
     or char_length(coalesce(p_room_label,''))>80 then
    raise exception 'Invalid assessment details' using errcode='22023';
  end if;
  select * into v_class from public.institute_classes
   where id=p_class_id and status='active' and academic_year=p_academic_year;
  select * into v_subject from public.institute_subjects
   where id=p_subject_id and is_active and stage=v_class.stage;
  select * into v_teacher from public.institute_teachers
   where id=p_teacher_id and is_active and subject=v_subject.subject_name;
  if v_class.id is null or v_subject.id is null or v_teacher.id is null then
    raise exception 'Class, subject, teacher or academic year is not compatible';
  end if;
  if not (select public.institute_assessment_actor_can_manage_v2(v_actor,p_teacher_id)) then
    raise exception 'Only manager or this assigned teacher may manage the assessment' using errcode='42501';
  end if;
  if p_assessment_id is null then
    insert into public.institute_assessments_v2
      (academic_year,class_id,subject_id,teacher_id,title,assessment_type,assessment_date,
       max_score,instructions,assessment_mode,room_label,created_by)
    values (p_academic_year,p_class_id,p_subject_id,p_teacher_id,btrim(p_title),p_type,p_date,
       p_max_score,nullif(btrim(coalesce(p_instructions,'')),''),p_assessment_mode,
       nullif(btrim(coalesce(p_room_label,'')),''),v_actor)
    returning id into v_id;
  else
    update public.institute_assessments_v2
       set title=btrim(p_title),assessment_type=p_type,assessment_date=p_date,
           max_score=p_max_score,instructions=nullif(btrim(coalesce(p_instructions,'')),''),
           assessment_mode=p_assessment_mode,room_label=nullif(btrim(coalesce(p_room_label,'')),''),
           updated_at=statement_timestamp()
     where id=p_assessment_id and status='draft'
       and class_id=p_class_id and subject_id=p_subject_id and teacher_id=p_teacher_id
     returning id into v_id;
    if v_id is null then raise exception 'Only a matching draft assessment can be edited'; end if;
  end if;
  return v_id;
end;
$function$;

create function public.institute_publish_group_assessment_v2(p_assessment_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_a public.institute_assessments_v2%rowtype;
  v_count integer;
  v_cutoff timestamptz;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_a from public.institute_assessments_v2
   where id=p_assessment_id for update;
  if not found or v_a.status<>'draft' then raise exception 'Draft assessment not found'; end if;
  if not (select public.institute_assessment_actor_can_manage_v2(v_actor,v_a.teacher_id)) then
    raise exception 'Not authorized to publish this assessment' using errcode='42501';
  end if;
  v_cutoff := (v_a.assessment_date::timestamp at time zone 'Asia/Baghdad');
  insert into public.institute_assessment_roster_v2
    (assessment_id,student_membership_id,student_subject_assignment_id)
  select v_a.id,ss.membership_id,ss.id
    from public.institute_student_subjects ss
    join public.institute_class_assignments ca
      on ca.membership_id=ss.membership_id and ca.class_id=v_a.class_id
     and ca.valid_from<=v_cutoff and (ca.valid_to is null or ca.valid_to>v_cutoff)
    join public.institute_memberships m
      on m.id=ss.membership_id and m.membership_type='student' and m.status='approved'
     and m.academic_year=v_a.academic_year
   where ss.subject_id=v_a.subject_id and ss.teacher_id=v_a.teacher_id
     and ss.status='active' and ss.valid_from<=v_cutoff
     and (ss.valid_to is null or ss.valid_to>v_cutoff)
   order by ss.membership_id
   on conflict (assessment_id,student_membership_id) do nothing;
  get diagnostics v_count=row_count;
  if v_count=0 then raise exception 'No eligible students for this class, subject and teacher'; end if;
  insert into public.institute_assessment_attendance_v2(assessment_id,student_membership_id)
  select r.assessment_id,r.student_membership_id
    from public.institute_assessment_roster_v2 r
   where r.assessment_id=v_a.id
  on conflict (assessment_id,student_membership_id) do nothing;
  insert into public.institute_assessment_results_v2(assessment_id,student_membership_id)
  select r.assessment_id,r.student_membership_id
    from public.institute_assessment_roster_v2 r
   where r.assessment_id=v_a.id
  on conflict (assessment_id,student_membership_id) do nothing;
  update public.institute_assessments_v2
     set status='published',published_by=v_actor,published_at=statement_timestamp(),
         updated_at=statement_timestamp()
   where id=v_a.id;
  return v_count;
end;
$function$;

create function public.institute_set_group_result_v2(
  p_assessment_id uuid,p_student_membership_id uuid,p_new_status text,
  p_score numeric default null,p_feedback text default null,
  p_feedback_visibility text default 'private',p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_a public.institute_assessments_v2%rowtype;
  v_r public.institute_assessment_results_v2%rowtype;
  v_initial_status text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_new_status is null or p_new_status not in ('graded','absent','excused') then
    raise exception 'Status must be graded, absent or excused' using errcode='22023';
  end if;
  if p_feedback_visibility not in ('private','student_and_guardian')
     or char_length(coalesce(p_feedback,''))>2000 then
    raise exception 'Invalid feedback visibility or length' using errcode='22023';
  end if;
  select * into v_a from public.institute_assessments_v2
   where id=p_assessment_id for update;
  if not found or v_a.status not in ('published','closed') then
    raise exception 'Published or closed assessment not found';
  end if;
  if not (select public.institute_assessment_actor_can_manage_v2(v_actor,v_a.teacher_id)) then
    raise exception 'Not authorized for this assessment' using errcode='42501';
  end if;
  if v_a.status='closed' and not (select public.is_institute_admin()) then
    raise exception 'Only manager may correct a result after assessment closure' using errcode='42501';
  end if;
  select * into v_r from public.institute_assessment_results_v2
   where assessment_id=p_assessment_id and student_membership_id=p_student_membership_id
   for update;
  if not found then raise exception 'Student is not in the frozen assessment roster'; end if;
  if p_new_status='graded' and (p_score is null or p_score<0 or p_score>v_a.max_score) then
    raise exception 'Score must be between zero and the maximum score' using errcode='22023';
  end if;
  if p_new_status<>'graded' and p_score is not null then
    raise exception 'Absent/excused result cannot contain a score' using errcode='22023';
  end if;
  if v_r.result_status<>'pending' and nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'Changing an existing result requires a reason' using errcode='22023';
  end if;
  insert into public.institute_assessment_result_audit_v2
    (result_id,actor_user_id,old_status,new_status,old_score,new_score,reason)
  values(v_r.id,v_actor,v_r.result_status,p_new_status,v_r.score,p_score,
    coalesce(nullif(left(btrim(coalesce(p_reason,'')),1000),''),'Initial result entry'));
  update public.institute_assessment_results_v2
     set result_status=p_new_status,score=case when p_new_status='graded' then p_score else null end,
         teacher_feedback=nullif(btrim(coalesce(p_feedback,'')),''),
         feedback_visibility=p_feedback_visibility,
         graded_by=case when p_new_status='graded' then v_actor else null end,
         graded_at=case when p_new_status='graded' then statement_timestamp() else null end,
         updated_at=statement_timestamp()
   where id=v_r.id;
end;
$function$;

create function public.institute_close_group_assessment_v2(p_assessment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid()); v_a public.institute_assessments_v2%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_a from public.institute_assessments_v2 where id=p_assessment_id for update;
  if not found or v_a.status<>'published' then raise exception 'Published assessment not found'; end if;
  if not (select public.institute_assessment_actor_can_manage_v2(v_actor,v_a.teacher_id)) then
    raise exception 'Not authorized to close this assessment' using errcode='42501';
  end if;
  update public.institute_assessments_v2 set status='closed',closed_by=v_actor,
    closed_at=statement_timestamp(),updated_at=statement_timestamp() where id=v_a.id;
end;
$function$;

create function public.institute_cancel_group_assessment_v2(p_assessment_id uuid,p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid()); v_a public.institute_assessments_v2%rowtype;
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only institute manager may cancel assessments' using errcode='42501';
  end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'Cancellation reason is required' using errcode='22023';
  end if;
  select * into v_a from public.institute_assessments_v2 where id=p_assessment_id for update;
  if not found or v_a.status not in ('draft','published') then
    raise exception 'Only draft or published assessments may be cancelled';
  end if;
  update public.institute_assessments_v2 set status='cancelled',cancelled_by=v_actor,
    cancelled_at=statement_timestamp(),cancellation_reason=left(btrim(p_reason),1000),
    updated_at=statement_timestamp() where id=v_a.id;
end;
$function$;

create function public.institute_list_my_group_assessments_v2(
  p_from date,p_to date
)
returns table (
  assessment_id uuid,class_name text,subject_name text,teacher_name text,
  title text,assessment_type text,assessment_date date,max_score numeric,
  result_status text,score numeric,teacher_feedback text,feedback_visibility text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_from is null or p_to is null or p_to<p_from or p_to>p_from+92 then
    raise exception 'Date range must be valid and no longer than 93 days' using errcode='22023';
  end if;
  return query
  select a.id,c.class_name,s.subject_name,t.full_name,a.title,a.assessment_type,
         a.assessment_date,a.max_score,r.result_status,r.score,
         case when r.feedback_visibility='student_and_guardian' then r.teacher_feedback else null end,
         r.feedback_visibility
    from public.institute_assessments_v2 a
    join public.institute_assessment_roster_v2 ro on ro.assessment_id=a.id
    join public.institute_assessment_results_v2 r
      on r.assessment_id=a.id and r.student_membership_id=ro.student_membership_id
    join public.institute_classes c on c.id=a.class_id
    join public.institute_subjects s on s.id=a.subject_id
    join public.institute_teachers t on t.id=a.teacher_id
    join public.institute_memberships m on m.id=ro.student_membership_id
   where a.status in ('published','closed') and a.assessment_date between p_from and p_to
     and m.user_id=v_actor and m.membership_type='student' and m.status='approved'
  order by a.assessment_date desc,a.created_at desc;
end;
$function$;


-- Append-only audit for exam-sitting attendance corrections.
create table public.institute_assessment_attendance_audit_v2 (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null,
  student_membership_id uuid not null,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  old_status text not null,
  new_status text not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  changed_at timestamptz not null default statement_timestamp(),
  foreign key (assessment_id,student_membership_id)
    references public.institute_assessment_roster_v2(assessment_id,student_membership_id)
    on delete restrict
);
create index institute_assessment_attendance_audit_v2_lookup_idx
  on public.institute_assessment_attendance_audit_v2(assessment_id,student_membership_id,changed_at desc);
alter table public.institute_assessment_attendance_audit_v2 enable row level security;
revoke all on public.institute_assessment_attendance_audit_v2 from public,anon,authenticated;

-- Assigned teacher or manager marks exam attendance; every change is audited.
create function public.institute_mark_group_exam_attendance_v2(
  p_assessment_id uuid,p_student_membership_id uuid,p_new_status text,p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_a public.institute_assessments_v2%rowtype;
  v_old text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_new_status is null or p_new_status not in ('present','absent','excused') then
    raise exception 'Attendance must be present, absent or excused' using errcode='22023';
  end if;
  select * into v_a from public.institute_assessments_v2
   where id=p_assessment_id for update;
  if not found or v_a.status not in ('published','closed') then
    raise exception 'Published or closed assessment not found';
  end if;
  if not (select public.institute_assessment_actor_can_manage_v2(v_actor,v_a.teacher_id)) then
    raise exception 'Only the assigned teacher or manager may mark exam attendance' using errcode='42501';
  end if;
  if v_a.status='closed' and not (select public.is_institute_admin()) then
    raise exception 'Only manager may correct attendance after assessment closure' using errcode='42501';
  end if;
  select attendance_status into v_old
    from public.institute_assessment_attendance_v2
   where assessment_id=p_assessment_id and student_membership_id=p_student_membership_id
   for update;
  if not found then raise exception 'Student is not in the frozen assessment roster'; end if;
  if v_old<>'unmarked' and nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'Changing exam attendance requires a reason' using errcode='22023';
  end if;
  insert into public.institute_assessment_attendance_audit_v2
    (assessment_id,student_membership_id,actor_user_id,old_status,new_status,reason)
  values (p_assessment_id,p_student_membership_id,v_actor,v_old,p_new_status,
    coalesce(nullif(left(btrim(coalesce(p_reason,'')),1000),''),'Initial attendance entry'));
  update public.institute_assessment_attendance_v2
     set attendance_status=p_new_status,marked_by=v_actor,marked_at=statement_timestamp()
   where assessment_id=p_assessment_id and student_membership_id=p_student_membership_id;
end;
$function$;

-- Assigned-teacher gradebook: only the teacher's own assessments and frozen rosters.
create function public.institute_list_teacher_group_results_v2(
  p_assessment_id uuid
)
returns table (
  assessment_id uuid,assessment_title text,assessment_type text,assessment_date date,
  max_score numeric,assessment_status text,student_membership_id uuid,
  student_name text,result_status text,score numeric,teacher_feedback text,
  feedback_visibility text,exam_attendance text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid()); v_teacher_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select a.teacher_id into v_teacher_id
    from public.institute_assessments_v2 a where a.id=p_assessment_id;
  if v_teacher_id is null then raise exception 'Assessment not found'; end if;
  if not (select public.institute_assessment_actor_can_manage_v2(v_actor,v_teacher_id)) then
    raise exception 'Not authorized to view this teacher gradebook' using errcode='42501';
  end if;
  return query
  select a.id,a.title,a.assessment_type,a.assessment_date,a.max_score,a.status,
         ro.student_membership_id,ap.student_name,r.result_status,r.score,
         r.teacher_feedback,r.feedback_visibility,att.attendance_status
    from public.institute_assessments_v2 a
    join public.institute_assessment_roster_v2 ro on ro.assessment_id=a.id
    join public.institute_memberships m on m.id=ro.student_membership_id
    join public.institute_applications ap on ap.id=m.application_id
    join public.institute_assessment_results_v2 r
      on r.assessment_id=ro.assessment_id and r.student_membership_id=ro.student_membership_id
    left join public.institute_assessment_attendance_v2 att
      on att.assessment_id=ro.assessment_id and att.student_membership_id=ro.student_membership_id
   where a.id=p_assessment_id and a.status in ('published','closed')
   order by ap.student_name;
end;
$function$;

-- Manager-only result audit reader; bounded to one assessment and its frozen roster.
create function public.institute_list_group_result_audit_v2(p_assessment_id uuid)
returns table (
  audit_id uuid,student_membership_id uuid,actor_user_id uuid,
  old_status text,new_status text,old_score numeric,new_score numeric,
  reason text,changed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not (select public.is_institute_admin()) then
    raise exception 'Only institute manager may read result audit' using errcode='42501';
  end if;
  if not exists(select 1 from public.institute_assessments_v2 where id=p_assessment_id) then
    raise exception 'Assessment not found';
  end if;
  return query
  select au.id,r.student_membership_id,au.actor_user_id,au.old_status,au.new_status,
         au.old_score,au.new_score,au.reason,au.changed_at
    from public.institute_assessment_result_audit_v2 au
    join public.institute_assessment_results_v2 r on r.id=au.result_id
   where r.assessment_id=p_assessment_id
   order by au.changed_at desc,au.id desc
   limit 500;
end;
$function$;




-- Assigned teacher assessment selector; returns only that teacher's published/closed work.
create function public.institute_list_teacher_assessments_v2()
returns table (
  assessment_id uuid,title text,assessment_type text,assessment_date date,
  max_score numeric,assessment_status text,class_name text,subject_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  return query
  select a.id,a.title,a.assessment_type,a.assessment_date,a.max_score,a.status,
         c.class_name,s.subject_name
    from public.institute_assessments_v2 a
    join public.institute_classes c on c.id=a.class_id
    join public.institute_subjects s on s.id=a.subject_id
    join public.institute_teacher_accounts ta on ta.teacher_id=a.teacher_id
   where ta.user_id=v_actor and ta.is_active
     and exists(select 1 from public.institute_teachers t where t.id=a.teacher_id and t.is_active)
     and exists(select 1 from public.institute_memberships tm
                 where tm.user_id=v_actor and tm.teacher_id=a.teacher_id
                   and tm.membership_type='teacher' and tm.status='approved')
     and a.status in ('published','closed')
   order by a.assessment_date desc,a.created_at desc
   limit 100;
end;
$function$;



-- List only currently verified children for the authenticated guardian.
-- No raw guardian/student contact details are returned.
create function public.institute_list_my_verified_children_v2()
returns table (
  student_membership_id uuid,student_name text,stage text,academic_year text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  return query
  select sm.id,ap.student_name,ap.stage,sm.academic_year
    from public.institute_guardian_student_links l
    join public.institute_memberships gm on gm.id=l.guardian_membership_id
    join public.institute_memberships sm on sm.id=l.student_membership_id
    join public.institute_applications ap on ap.id=sm.application_id
   where gm.user_id=v_actor and gm.membership_type='guardian' and gm.status='approved'
     and sm.membership_type='student' and sm.status='approved'
     and gm.academic_year=sm.academic_year
     and l.status='verified' and l.valid_to is null
   order by ap.student_name
   limit 50;
end;
$function$;


-- Verified guardian result reader. A guardian sees only currently verified links
-- for approved memberships in the same academic year; private feedback is hidden.
create function public.institute_list_guardian_group_results_v2(
  p_student_membership_id uuid,p_from date,p_to date
)
returns table (
  assessment_id uuid,class_name text,subject_name text,teacher_name text,
  title text,assessment_type text,assessment_date date,max_score numeric,
  result_status text,score numeric,teacher_feedback text,feedback_visibility text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_student_membership_id is null or p_from is null or p_to is null
     or p_to<p_from or p_to>p_from+92 then
    raise exception 'Student and a valid date range of no more than 93 days are required' using errcode='22023';
  end if;
  if not exists (
    select 1
      from public.institute_guardian_student_links l
      join public.institute_memberships gm on gm.id=l.guardian_membership_id
      join public.institute_memberships sm on sm.id=l.student_membership_id
     where l.student_membership_id=p_student_membership_id
       and l.status='verified' and l.valid_to is null
       and gm.user_id=v_actor and gm.membership_type='guardian' and gm.status='approved'
       and sm.membership_type='student' and sm.status='approved'
       and gm.academic_year=sm.academic_year
  ) then
    raise exception 'No verified guardian access for this student' using errcode='42501';
  end if;
  return query
  select a.id,c.class_name,s.subject_name,t.full_name,a.title,a.assessment_type,
         a.assessment_date,a.max_score,r.result_status,r.score,
         case when r.feedback_visibility='student_and_guardian' then r.teacher_feedback else null end,
         r.feedback_visibility
    from public.institute_assessments_v2 a
    join public.institute_assessment_roster_v2 ro on ro.assessment_id=a.id
    join public.institute_assessment_results_v2 r
      on r.assessment_id=ro.assessment_id and r.student_membership_id=ro.student_membership_id
    join public.institute_classes c on c.id=a.class_id
    join public.institute_subjects s on s.id=a.subject_id
    join public.institute_teachers t on t.id=a.teacher_id
   where ro.student_membership_id=p_student_membership_id
     and a.status in ('published','closed') and a.assessment_date between p_from and p_to
   order by a.assessment_date desc,a.created_at desc;
end;
$function$;


-- Manager-only bounded selector for published/closed assessments.
create function public.institute_list_manager_assessments_v2()
returns table (
  assessment_id uuid,title text,assessment_type text,assessment_date date,
  max_score numeric,assessment_status text,assessment_mode text,
  class_name text,subject_name text,teacher_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not (select public.is_institute_admin()) then
    raise exception 'Only institute manager may list group assessments' using errcode='42501';
  end if;
  return query
  select a.id,a.title,a.assessment_type,a.assessment_date,a.max_score,a.status,
         a.assessment_mode,c.class_name,s.subject_name,t.full_name
    from public.institute_assessments_v2 a
    join public.institute_classes c on c.id=a.class_id
    join public.institute_subjects s on s.id=a.subject_id
    join public.institute_teachers t on t.id=a.teacher_id
   where a.status in ('published','closed')
   order by a.assessment_date desc,a.created_at desc
   limit 100;
end;
$function$;

-- Manager-wide assessment reader, bounded to one assessment and its frozen roster.
create function public.institute_list_manager_group_results_v2(p_assessment_id uuid)
returns table (
  assessment_id uuid,assessment_title text,assessment_type text,assessment_date date,
  max_score numeric,assessment_status text,class_name text,subject_name text,
  teacher_name text,student_membership_id uuid,student_name text,
  result_status text,score numeric,teacher_feedback text,feedback_visibility text,
  exam_attendance text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not (select public.is_institute_admin()) then
    raise exception 'Only institute manager may view all group results' using errcode='42501';
  end if;
  if not exists(select 1 from public.institute_assessments_v2 where id=p_assessment_id) then
    raise exception 'Assessment not found';
  end if;
  return query
  select a.id,a.title,a.assessment_type,a.assessment_date,a.max_score,a.status,
         c.class_name,s.subject_name,t.full_name,ro.student_membership_id,
         ap.student_name,r.result_status,r.score,r.teacher_feedback,r.feedback_visibility,
         att.attendance_status
    from public.institute_assessments_v2 a
    join public.institute_classes c on c.id=a.class_id
    join public.institute_subjects s on s.id=a.subject_id
    join public.institute_teachers t on t.id=a.teacher_id
    join public.institute_assessment_roster_v2 ro on ro.assessment_id=a.id
    join public.institute_memberships m on m.id=ro.student_membership_id
    join public.institute_applications ap on ap.id=m.application_id
    join public.institute_assessment_results_v2 r
      on r.assessment_id=ro.assessment_id and r.student_membership_id=ro.student_membership_id
    left join public.institute_assessment_attendance_v2 att
      on att.assessment_id=ro.assessment_id and att.student_membership_id=ro.student_membership_id
   where a.id=p_assessment_id
   order by ap.student_name;
end;
$function$;


revoke all on function public.institute_mark_group_exam_attendance_v2(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.institute_mark_group_exam_attendance_v2(uuid,uuid,text,text) to authenticated;
revoke all on function public.institute_list_teacher_group_results_v2(uuid) from public,anon,authenticated;
grant execute on function public.institute_list_teacher_group_results_v2(uuid) to authenticated;
revoke all on function public.institute_list_group_result_audit_v2(uuid) from public,anon,authenticated;
grant execute on function public.institute_list_group_result_audit_v2(uuid) to authenticated;

revoke all on function public.institute_list_teacher_assessments_v2() from public,anon,authenticated;
grant execute on function public.institute_list_teacher_assessments_v2() to authenticated;
revoke all on function public.institute_list_my_verified_children_v2() from public,anon,authenticated;
grant execute on function public.institute_list_my_verified_children_v2() to authenticated;
revoke all on function public.institute_list_guardian_group_results_v2(uuid,date,date) from public,anon,authenticated;
grant execute on function public.institute_list_guardian_group_results_v2(uuid,date,date) to authenticated;
revoke all on function public.institute_list_manager_group_results_v2(uuid) from public,anon,authenticated;
grant execute on function public.institute_list_manager_group_results_v2(uuid) to authenticated;

-- No direct table privileges; all reads and writes must use narrowly scoped RPCs.
revoke all on function public.institute_save_group_assessment_v2(uuid,text,uuid,uuid,uuid,text,text,date,numeric,text,text,text) from public,anon,authenticated;
grant execute on function public.institute_save_group_assessment_v2(uuid,text,uuid,uuid,uuid,text,text,date,numeric,text,text,text) to authenticated;
revoke all on function public.institute_publish_group_assessment_v2(uuid) from public,anon;
grant execute on function public.institute_publish_group_assessment_v2(uuid) to authenticated;
revoke all on function public.institute_set_group_result_v2(uuid,uuid,text,numeric,text,text,text) from public,anon;
grant execute on function public.institute_set_group_result_v2(uuid,uuid,text,numeric,text,text,text) to authenticated;
revoke all on function public.institute_close_group_assessment_v2(uuid) from public,anon;
grant execute on function public.institute_close_group_assessment_v2(uuid) to authenticated;
revoke all on function public.institute_cancel_group_assessment_v2(uuid,text) from public,anon;
grant execute on function public.institute_cancel_group_assessment_v2(uuid,text) to authenticated;
revoke all on function public.institute_list_my_group_assessments_v2(date,date) from public,anon;
grant execute on function public.institute_list_my_group_assessments_v2(date,date) to authenticated;

-- Review blockers:
-- * Attendance marking and append-only audit drafts now exist; add role-safe attendance readers.
-- * Teacher gradebook reader and manager-only result-audit reader drafts now exist.
-- * Teacher grade entry is limited to the assessment teacher identity and frozen roster;
--   daily_exam and monthly_exam are supported types, with paper_in_person as default.
-- * Guardian and manager result readers now exist as scoped RPC drafts.
-- * Keep exam attendance and academic result independent; attendance is not
--   automatically converted to a score or lesson attendance status.
-- * Confirm publication snapshot is non-empty and idempotent under concurrency.
-- * Validate teacher assignment eligibility against current class roster policy.
-- * Test lifecycle races, status transitions, score bounds, teacher transfer,
--   teacher deactivation, privacy, and audit append-only behavior in isolation.
-- * Teacher access is revoked when the teacher account or teacher record is deactivated;
--   historical gradebook ownership remains frozen in the assessment teacher_id.
-- * Review SECURITY DEFINER ownership, fixed search_path, ACLs, and helper
--   invocation model in one consolidated migration.
revoke all on function public.institute_list_manager_assessments_v2() from public,anon,authenticated;
grant execute on function public.institute_list_manager_assessments_v2() to authenticated;

-- Keep ACL review inside the same transaction as the function definitions.
rollback;

-- REVIEW ONLY; DO NOT APPLY TO PRODUCTION.
-- Depends on the canonical institute_memberships and institute_student_subjects
-- tables from the reviewed foundation/academic design. This draft deliberately
-- uses *_proposed table names so it cannot be mistaken for deployed objects.
begin;
create table public.institute_assessments_proposed (
 id uuid primary key default gen_random_uuid(),
 student_subject_id uuid not null references public.institute_student_subjects(id) on delete restrict,
 assessment_title text not null check(length(trim(assessment_title))>0),
 assessment_type text not null check(assessment_type in ('monthly_exam','midterm_exam','final_exam','quiz','homework','oral','participation','other')),
 assessment_date date not null,
 max_score numeric(7,2) not null check(max_score>0),
 weight_percent numeric(5,2) check(weight_percent is null or (weight_percent>0 and weight_percent<=100)),
 instructions text,
 status text not null default 'draft' check(status in ('draft','published','closed','cancelled')),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),published_at timestamptz,
 constraint institute_assessment_publish_state check((status='published' and published_at is not null) or status<>'published')
);
create index institute_assessments_assignment_date_idx on public.institute_assessments_proposed(student_subject_id,assessment_date desc);
create table public.institute_student_results_proposed (
 id uuid primary key default gen_random_uuid(),
 assessment_id uuid not null references public.institute_assessments_proposed(id) on delete restrict,
 student_membership_id uuid not null references public.institute_memberships(id) on delete restrict,
 result_status text not null default 'pending' check(result_status in ('pending','graded','absent','excused')),
 score numeric(7,2),teacher_feedback text,graded_by uuid references auth.users(id) on delete restrict,graded_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 constraint institute_result_score_state check((result_status='graded' and score is not null and score>=0 and graded_by is not null and graded_at is not null) or (result_status<>'graded' and score is null)),
 constraint institute_result_unique_student_assessment unique(assessment_id,student_membership_id)
);
create index institute_results_student_history_idx on public.institute_student_results_proposed(student_membership_id,updated_at desc);
create table public.institute_result_change_audit_proposed (
 id uuid primary key default gen_random_uuid(),
 result_id uuid not null references public.institute_student_results_proposed(id) on delete restrict,
 actor_user_id uuid not null references auth.users(id) on delete restrict,
 old_status text not null,new_status text not null,old_score numeric(7,2),new_score numeric(7,2),
 reason text not null check(length(trim(reason))>0),changed_at timestamptz not null default now()
);
create index institute_result_audit_result_idx on public.institute_result_change_audit_proposed(result_id,changed_at desc);
alter table public.institute_assessments_proposed enable row level security;
alter table public.institute_student_results_proposed enable row level security;
alter table public.institute_result_change_audit_proposed enable row level security;
revoke all on public.institute_assessments_proposed from public,anon,authenticated;
revoke all on public.institute_student_results_proposed from public,anon,authenticated;
revoke all on public.institute_result_change_audit_proposed from public,anon,authenticated;
-- Required before release (not implemented by this DDL-only draft):
-- * manager/assigned-teacher-only assessment creation and publication RPCs;
-- * assigned-teacher-only result entry; validate the assignment is current and
--   the student has an active matching subject assignment on assessment_date;
-- * score <= max_score and grader identity = auth.uid();
-- * published-only student/verified-guardian read views;
-- * correction RPC requiring a non-empty reason and atomically appending audit;
-- * no hard deletes; role-scoped RLS/views and derived aggregates.
-- The schema names the canonical student-subject assignment FK consistently.
rollback;

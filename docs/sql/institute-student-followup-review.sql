-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Student follow-up foundation for GEEL AL-MUSTAQBAL INSTITUTE.
-- Depends on the proposed institute_memberships, institute_student_subjects,
-- and the existing institute_teachers tables.
-- This draft intentionally grants access to institute managers only.
-- Teacher/student/guardian policies must be added after identity links are
-- approved and tested with separate test accounts.

begin;

-- Link an institute teacher record to a platform Auth user.
-- Only the manager may create or revoke this mapping.
create table if not exists public.institute_teacher_user_links (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  is_active boolean not null default true,
  verified_by uuid not null references auth.users(id) on delete restrict,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (teacher_id, user_id)
);
create unique index if not exists institute_one_active_teacher_record_per_user
  on public.institute_teacher_user_links(user_id) where is_active;

-- Guardian links are explicit and manager-verified; never infer from phone/name.
create table if not exists public.institute_guardian_links (
  id uuid primary key default gen_random_uuid(),
  guardian_user_id uuid not null references auth.users(id) on delete restrict,
  student_membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending','verified','revoked')),
  verified_by uuid references auth.users(id) on delete restrict,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'verified' and verified_by is not null and verified_at is not null)
      or status <> 'verified'),
  unique (guardian_user_id, student_membership_id)
);

create table if not exists public.institute_attendance (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  student_subject_id uuid references public.institute_student_subjects(id) on delete restrict,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  attendance_date date not null,
  session_label text,
  status text not null check (status in ('present','absent','late','excused')),
  teacher_note text,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists institute_attendance_one_record_per_session
  on public.institute_attendance(membership_id, coalesce(student_subject_id, '00000000-0000-0000-0000-000000000000'::uuid), attendance_date, coalesce(session_label, ''));
create index if not exists institute_attendance_student_date_idx
  on public.institute_attendance(membership_id, attendance_date desc);
create index if not exists institute_attendance_teacher_date_idx
  on public.institute_attendance(teacher_id, attendance_date desc);

create table if not exists public.institute_assessments (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.institute_subjects(id) on delete restrict,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  academic_year text not null,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  assessment_date date not null default current_date,
  max_score numeric(7,2) not null default 100 check (max_score > 0),
  is_published boolean not null default false,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.institute_student_grades (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.institute_assessments(id) on delete restrict,
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  score numeric(7,2) not null check (score >= 0),
  teacher_feedback text,
  graded_by uuid not null references auth.users(id) on delete restrict,
  graded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assessment_id, membership_id)
);

create table if not exists public.institute_student_notes (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  student_subject_id uuid references public.institute_student_subjects(id) on delete restrict,
  note_type text not null
    check (note_type in ('academic','behavioral','attendance','warning','general')),
  note_body text not null check (char_length(btrim(note_body)) between 2 and 3000),
  visibility text not null default 'guardian_and_student'
    check (visibility in ('manager_only','student_and_guardian')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists institute_student_notes_student_date_idx
  on public.institute_student_notes(membership_id, created_at desc);

create table if not exists public.institute_followup_alert_rules (
  id uuid primary key default gen_random_uuid(),
  alert_type text not null check (alert_type in ('absence','low_attendance','low_grade')),
  threshold_count integer,
  window_days integer,
  percentage_threshold numeric(5,2),
  is_enabled boolean not null default true,
  cooldown_days integer not null default 14 check (cooldown_days between 1 and 180),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now(),
  unique (alert_type)
);

create table if not exists public.institute_followup_alerts (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  alert_type text not null check (alert_type in ('absence','low_attendance','low_grade')),
  source_key text not null,
  title text not null,
  message text not null,
  evidence jsonb not null default '{}'::jsonb
    check (jsonb_typeof(evidence) = 'object'),
  status text not null default 'open'
    check (status in ('open','acknowledged','resolved','dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (membership_id, alert_type, source_key)
);
create index if not exists institute_followup_alerts_student_date_idx
  on public.institute_followup_alerts(membership_id, created_at desc);
create index if not exists institute_followup_alerts_open_idx
  on public.institute_followup_alerts(created_at desc) where status = 'open';

create table if not exists public.institute_followup_alert_recipients (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.institute_followup_alerts(id) on delete restrict,
  recipient_user_id uuid not null references auth.users(id) on delete restrict,
  recipient_type text not null check (recipient_type in ('student','guardian')),
  delivered_at timestamptz,
  read_at timestamptz,
  delivery_status text not null default 'queued'
    check (delivery_status in ('queued','sent','failed','skipped')),
  delivery_error text,
  created_at timestamptz not null default now(),
  unique (alert_id, recipient_user_id, recipient_type)
);

-- All tables are protected. Until identity-aware policies are completed,
-- only verified institute managers can access them through the Data API.
alter table public.institute_teacher_user_links enable row level security;
alter table public.institute_guardian_links enable row level security;
alter table public.institute_attendance enable row level security;
alter table public.institute_assessments enable row level security;
alter table public.institute_student_grades enable row level security;
alter table public.institute_student_notes enable row level security;
alter table public.institute_followup_alert_rules enable row level security;
alter table public.institute_followup_alerts enable row level security;
alter table public.institute_followup_alert_recipients enable row level security;

revoke all on public.institute_teacher_user_links,
  public.institute_guardian_links,
  public.institute_attendance,
  public.institute_assessments,
  public.institute_student_grades,
  public.institute_student_notes,
  public.institute_followup_alert_rules,
  public.institute_followup_alerts,
  public.institute_followup_alert_recipients
from public, anon, authenticated;

grant select, insert, update, delete on
  public.institute_teacher_user_links,
  public.institute_guardian_links,
  public.institute_attendance,
  public.institute_assessments,
  public.institute_student_grades,
  public.institute_student_notes,
  public.institute_followup_alert_rules,
  public.institute_followup_alerts,
  public.institute_followup_alert_recipients
to authenticated;

-- Manager-only policies: no student/teacher/guardian access until later review.
do $$
declare
  t text;
begin
  foreach t in array array[
    'institute_teacher_user_links',
    'institute_guardian_links',
    'institute_attendance',
    'institute_assessments',
    'institute_student_grades',
    'institute_student_notes',
    'institute_followup_alert_rules',
    'institute_followup_alerts',
    'institute_followup_alert_recipients'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_manager_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select public.is_institute_admin())) with check ((select public.is_institute_admin()))',
      t || '_manager_all', t
    );
  end loop;
end $$;

commit;

-- Consistency validation: a grade cannot exceed its assessment maximum.
create or replace function public.institute_validate_grade_score()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $func$
declare
  max_allowed numeric(7,2);
begin
  select a.max_score into max_allowed
  from public.institute_assessments a
  where a.id = new.assessment_id;

  if max_allowed is null then
    raise exception 'Assessment not found';
  end if;
  if new.score > max_allowed then
    raise exception 'Score cannot exceed assessment maximum (%)', max_allowed;
  end if;
  return new;
end;
$func$;
revoke all on function public.institute_validate_grade_score() from public, anon, authenticated;

drop trigger if exists institute_validate_grade_score_trg on public.institute_student_grades;
create trigger institute_validate_grade_score_trg
before insert or update of assessment_id, score
on public.institute_student_grades
for each row execute function public.institute_validate_grade_score();

-- Required before production:
-- 1. Confirm the existing institute_memberships/institute_student_subjects draft
--    is adopted and applied in a controlled development environment first.
-- 2. Test the score validation trigger and consider locking assessment maximum changes after grading.
-- 3. Validate teacher ownership through institute_teacher_user_links and
--    teacher-subject assignments before allowing attendance/grade/note writes.
-- 4. Add tested least-privilege SELECT policies for students and verified guardians.
-- 5. Add teacher INSERT/SELECT/UPDATE policies scoped to their active students.
-- 6. Implement alert generation idempotently; use a trusted server/DB process.
-- 7. Dispatch push notifications server-side; never expose service_role keys.
-- 8. Add pgTAP tests for manager, teacher, student, linked guardian,
--    unlinked guardian, unrelated student, and anon.
-- 9. New public-schema tables may require explicit Data API grants/opt-in
--    depending on project settings; verify exposure settings before rollout.
-- 10. This is a proposal only. It has not been executed on any database.

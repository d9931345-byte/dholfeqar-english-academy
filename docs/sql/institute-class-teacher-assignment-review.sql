-- REVIEW-ONLY INSTITUTE CLASS / SECTION / TEACHER ASSIGNMENT MODEL
-- DO NOT APPLY TO PRODUCTION.
-- Depends on a reviewed canonical public.institute_memberships table.
-- Expected columns: id, user_id, academic_year, membership_type, status.
-- Existing institute_applications.stage/gender/branch remain the source vocabulary.
-- "branch" is preserved as-is; confirm its business meaning before production use.

begin;

create table public.institute_class_sections_proposed (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null,
  stage text not null,
  gender text not null,
  branch text not null,
  section_code text not null,
  capacity integer,
  status text not null default 'active'
    check (status in ('active','paused','closed')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint institute_class_capacity_positive
    check (capacity is null or capacity > 0),
  constraint institute_class_section_identity_unique
    unique (academic_year, stage, gender, branch, section_code)
);

create table public.institute_student_class_assignments_proposed (
  id uuid primary key default gen_random_uuid(),
  student_membership_id uuid not null
    references public.institute_memberships(id) on delete restrict,
  class_section_id uuid not null
    references public.institute_class_sections_proposed(id) on delete restrict,
  status text not null default 'active'
    check (status in ('active','paused','ended')),
  assigned_by uuid not null references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  manager_note text,
  constraint institute_student_class_end_state_check
    check ((status = 'ended' and ended_at is not null)
        or (status <> 'ended' and ended_at is null))
);

-- A student has at most one active class section at a time.
create unique index institute_student_one_active_class_idx
  on public.institute_student_class_assignments_proposed(student_membership_id)
  where status = 'active';

create index institute_student_class_roster_idx
  on public.institute_student_class_assignments_proposed(class_section_id, status);

create table public.institute_teacher_subject_assignments_proposed (
  id uuid primary key default gen_random_uuid(),
  teacher_membership_id uuid not null
    references public.institute_memberships(id) on delete restrict,
  class_section_id uuid not null
    references public.institute_class_sections_proposed(id) on delete restrict,
  subject text not null,
  status text not null default 'active'
    check (status in ('active','paused','ended')),
  assigned_by uuid not null references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  manager_note text,
  constraint institute_teacher_assignment_end_state_check
    check ((status = 'ended' and ended_at is not null)
        or (status <> 'ended' and ended_at is null))
);

-- One active teacher per subject in a class section.
-- A teacher may teach multiple subjects/sections.
create unique index institute_one_teacher_per_section_subject_idx
  on public.institute_teacher_subject_assignments_proposed(class_section_id, subject)
  where status = 'active';

create index institute_teacher_assignment_roster_idx
  on public.institute_teacher_subject_assignments_proposed(teacher_membership_id, status);

-- Append-only audit trail for manager assignment changes.
create table public.institute_assignment_audit_proposed (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in (
    'class_created','class_updated','student_assigned','student_reassigned',
    'student_assignment_paused','student_assignment_ended',
    'teacher_assigned','teacher_reassigned','teacher_assignment_paused',
    'teacher_assignment_ended'
  )),
  target_id uuid not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

alter table public.institute_class_sections_proposed enable row level security;
alter table public.institute_student_class_assignments_proposed enable row level security;
alter table public.institute_teacher_subject_assignments_proposed enable row level security;
alter table public.institute_assignment_audit_proposed enable row level security;

-- No direct client writes. Reads are deliberately withheld here until
-- canonical membership + teacher roster projection policies are reviewed.
revoke all on public.institute_class_sections_proposed from public, anon, authenticated;
revoke all on public.institute_student_class_assignments_proposed from public, anon, authenticated;
revoke all on public.institute_teacher_subject_assignments_proposed from public, anon, authenticated;
revoke all on public.institute_assignment_audit_proposed from public, anon, authenticated;

-- Required manager-only RPC invariants before production:
-- 1. actor is checked using auth.uid() and institute_admins.
-- 2. student_membership_id is an approved student membership.
-- 3. teacher_membership_id is an approved teacher membership and matches
--    the existing active institute_teacher_accounts mapping.
-- 4. membership academic_year equals class academic_year.
-- 5. application stage/gender/branch match the selected class section.
-- 6. teacher assignment subject matches the teacher's existing subject.
-- 7. capacity is checked under row lock; concurrent assignment cannot exceed it.
-- 8. reassignment ends the prior active row and creates the new row atomically.
-- 9. every mutation writes before/after audit data in the same transaction.
-- 10. teacher roster reads use a minimal safe projection, never applications.

rollback;

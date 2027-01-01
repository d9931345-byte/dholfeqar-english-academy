-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Phase: attendance, timetable, guardian links, and teacher notes foundation.
-- Depends on the canonical institute_memberships, institute_classes,
-- institute_class_assignments, institute_student_subjects, institute_subjects,
-- institute_teachers, and institute_teacher_accounts objects.
-- This file deliberately ends with ROLLBACK and grants no client table access.
--
-- Important: these tables are only the storage foundation. Role-scoped read
-- views and narrow audited RPCs are release requirements and are NOT claimed
-- to be implemented by this draft.

begin;

-- One guardian membership may be linked to several student memberships.
-- A link is invisible until manager verification; revocation preserves history.
create table public.institute_guardian_student_links (
  id uuid primary key default gen_random_uuid(),
  guardian_membership_id uuid not null
    references public.institute_memberships(id) on delete restrict,
  student_membership_id uuid not null
    references public.institute_memberships(id) on delete restrict,
  relationship text not null
    check (relationship in ('father','mother','guardian','other')),
  status text not null default 'pending'
    check (status in ('pending','verified','rejected','revoked')),
  requested_by uuid not null references auth.users(id) on delete restrict,
  reviewed_by uuid references auth.users(id) on delete restrict,
  reviewed_at timestamptz,
  review_note text,
  valid_from timestamptz,
  valid_to timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint institute_guardian_link_distinct_members
    check (guardian_membership_id <> student_membership_id),
  constraint institute_guardian_link_review_state check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null
      and valid_from is null and valid_to is null)
    or (status = 'verified' and reviewed_by is not null and reviewed_at is not null
      and valid_from is not null and valid_to is null)
    or (status in ('rejected','revoked') and reviewed_by is not null
      and reviewed_at is not null and valid_to is not null)
  ),
  constraint institute_guardian_link_valid_period
    check (valid_to is null or valid_from is null or valid_to > valid_from)
);
create unique index institute_guardian_one_current_verified_link
  on public.institute_guardian_student_links(guardian_membership_id,student_membership_id)
  where status = 'verified' and valid_to is null;
create index institute_guardian_links_student_idx
  on public.institute_guardian_student_links(student_membership_id,status);

-- A timetable event represents one in-person session. The assignment is the
-- authoritative teacher+subject pairing; class is checked by the manager RPC.
create table public.institute_timetable_sessions (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null,
  class_id uuid not null references public.institute_classes(id) on delete restrict,
  student_subject_id uuid not null references public.institute_student_subjects(id) on delete restrict,
  session_date date not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  room_label text,
  session_status text not null default 'scheduled'
    check (session_status in ('scheduled','completed','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (session_date = (starts_at at time zone 'Asia/Baghdad')::date)
);
create index institute_timetable_class_date_idx
  on public.institute_timetable_sessions(class_id,starts_at);
create index institute_timetable_assignment_date_idx
  on public.institute_timetable_sessions(student_subject_id,starts_at);

-- Attendance is recorded against a scheduled session and its exact current
-- subject assignment. Absence reason is optional and must not expose guardian
-- phone/address data to teachers.
create table public.institute_attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.institute_timetable_sessions(id) on delete restrict,
  student_membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  attendance_status text not null
    check (attendance_status in ('present','absent','late','excused')),
  teacher_note text,
  marked_by uuid not null references auth.users(id) on delete restrict,
  marked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(session_id,student_membership_id)
);
create index institute_attendance_student_history_idx
  on public.institute_attendance_records(student_membership_id,marked_at desc);

-- Notes belong to the exact student-subject assignment. Parent visibility is
-- explicit and off by default; private manager/teacher notes remain private.
create table public.institute_teacher_notes (
  id uuid primary key default gen_random_uuid(),
  student_subject_id uuid not null references public.institute_student_subjects(id) on delete restrict,
  student_membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  note_text text not null check (char_length(btrim(note_text)) between 1 and 2000),
  visibility text not null default 'manager_only'
    check (visibility in ('manager_only','student_and_verified_guardian')),
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index institute_teacher_notes_student_idx
  on public.institute_teacher_notes(student_membership_id,created_at desc)
  where archived_at is null;

alter table public.institute_guardian_student_links enable row level security;
alter table public.institute_timetable_sessions enable row level security;
alter table public.institute_attendance_records enable row level security;
alter table public.institute_teacher_notes enable row level security;

revoke all on public.institute_guardian_student_links,
  public.institute_timetable_sessions,
  public.institute_attendance_records,
  public.institute_teacher_notes
  from public, anon, authenticated;

-- Deliberately no client policies or grants in this storage-only draft.
-- Add narrow SELECT policies/views and RPCs in a separately reviewed
-- consolidated migration. Never solve this by granting table-wide access.

-- Required RPC contract before release:
-- 1. Guardian request-link: authenticate guardian membership; verify both
--    memberships are approved, active, same academic year, correct types.
-- 2. Manager verify/reject/revoke link: lock row; audit actor, reason and time.
-- 3. Timetable create/update/cancel: manager only; validate current class and
--    student-subject assignment; reject overlapping sessions for same class
--    or mapped teacher; use Asia/Baghdad for local session date.
-- 4. Attendance mark/update: manager or teacher mapped to the session's
--    student_subjects.teacher_id; session must be valid; student must have
--    active class and subject assignment; corrections require audit reason.
-- 5. Teacher notes: only manager or assigned teacher may create/update;
--    assignment and student membership must match; parent view only when
--    visibility='student_and_verified_guardian' and link is currently verified.
-- 6. Read models: student sees own records; teacher sees only assigned subject
--    records; guardian sees only verified linked children; manager sees all.
-- 7. Notifications: absence and low-score events only, to manager/student/
--    verified guardian as configured. Do not send attendance notifications.
--
-- Mandatory isolated tests:
-- * Guardian A cannot read Student B without a verified active link.
-- * Revoked/rejected/pending links expose no student records.
-- * One guardian can link multiple children; duplicate active link is rejected.
-- * Teacher A cannot create sessions or attendance for Teacher B assignments.
-- * No class or teacher timetable overlaps, including concurrent inserts.
-- * A student transferred to another class/teacher retains historical records,
--   while current teacher visibility follows only the active assignment.
-- * Parent cannot read manager-only notes.
rollback;

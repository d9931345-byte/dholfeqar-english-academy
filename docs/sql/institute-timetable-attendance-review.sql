-- REVIEW-ONLY INSTITUTE TIMETABLE / SESSION / ATTENDANCE MODEL
-- DO NOT APPLY TO PRODUCTION. Depends on finalized canonical memberships,
-- class sections, and teacher-subject assignments. All writes via reviewed RPCs.
begin;
create table public.institute_timetable_slots_proposed (
 id uuid primary key default gen_random_uuid(),
 class_section_id uuid not null references public.institute_class_sections_proposed(id) on delete restrict,
 teacher_subject_assignment_id uuid not null references public.institute_teacher_subject_assignments_proposed(id) on delete restrict,
 weekday smallint not null check (weekday between 0 and 6),
 starts_at time not null, ends_at time not null, room_label text,
 valid_from date not null, valid_until date,
 status text not null default 'active' check(status in ('active','paused','ended')),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint institute_timetable_time_order check(ends_at > starts_at),
 constraint institute_timetable_date_order check(valid_until is null or valid_until >= valid_from)
);
create index institute_timetable_class_weekday_idx on public.institute_timetable_slots_proposed(class_section_id,weekday,starts_at) where status='active';
create index institute_timetable_teacher_weekday_idx on public.institute_timetable_slots_proposed(teacher_subject_assignment_id,weekday,starts_at) where status='active';
create table public.institute_class_sessions_proposed (
 id uuid primary key default gen_random_uuid(),
 timetable_slot_id uuid references public.institute_timetable_slots_proposed(id) on delete restrict,
 class_section_id uuid not null references public.institute_class_sections_proposed(id) on delete restrict,
 teacher_subject_assignment_id uuid not null references public.institute_teacher_subject_assignments_proposed(id) on delete restrict,
 session_date date not null, starts_at timestamptz, ends_at timestamptz, subject text not null,
 status text not null default 'scheduled' check(status in ('scheduled','completed','cancelled')),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint institute_session_time_order check(starts_at is null or ends_at is null or ends_at > starts_at)
);
create unique index institute_session_slot_date_unique on public.institute_class_sessions_proposed(timetable_slot_id,session_date) where timetable_slot_id is not null;
create index institute_sessions_class_date_idx on public.institute_class_sessions_proposed(class_section_id,session_date desc);
create table public.institute_attendance_records_proposed (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.institute_class_sessions_proposed(id) on delete restrict,
 student_membership_id uuid not null references public.institute_memberships(id) on delete restrict,
 attendance_status text not null check(attendance_status in ('present','absent','late','excused')),
 minutes_late integer, teacher_note text,
 marked_by uuid not null references auth.users(id) on delete restrict,
 marked_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint institute_attendance_minutes_check check(
  (attendance_status='late' and minutes_late is not null and minutes_late>0)
  or (attendance_status<>'late' and minutes_late is null)),
 constraint institute_attendance_one_per_student_session unique(session_id,student_membership_id)
);
create index institute_attendance_student_history_idx on public.institute_attendance_records_proposed(student_membership_id,marked_at desc);
create index institute_attendance_session_status_idx on public.institute_attendance_records_proposed(session_id,attendance_status);
create table public.institute_attendance_change_audit_proposed (
 id uuid primary key default gen_random_uuid(),
 attendance_record_id uuid not null references public.institute_attendance_records_proposed(id) on delete restrict,
 actor_user_id uuid not null references auth.users(id) on delete restrict,
 old_status text not null check(old_status in ('present','absent','late','excused')),
 new_status text not null check(new_status in ('present','absent','late','excused')),
 old_note text,new_note text,reason text not null,changed_at timestamptz not null default now()
);
create index institute_attendance_audit_record_idx on public.institute_attendance_change_audit_proposed(attendance_record_id,changed_at desc);
alter table public.institute_timetable_slots_proposed enable row level security;
alter table public.institute_class_sessions_proposed enable row level security;
alter table public.institute_attendance_records_proposed enable row level security;
alter table public.institute_attendance_change_audit_proposed enable row level security;
revoke all on public.institute_timetable_slots_proposed from public,anon,authenticated;
revoke all on public.institute_class_sessions_proposed from public,anon,authenticated;
revoke all on public.institute_attendance_records_proposed from public,anon,authenticated;
revoke all on public.institute_attendance_change_audit_proposed from public,anon,authenticated;
-- RPC invariants: slot class matches teacher assignment section; subject is sourced
-- from assignment; reject overlapping active slots for same teacher or class using
-- serialization; only manager/assigned teacher marks attendance; student must be
-- actively assigned to session class on session_date; cancelled sessions reject
-- attendance; corrections require reason and append audit atomically; no hard delete;
-- expose only privacy-safe role-specific views; derive summaries, never store totals.
rollback;

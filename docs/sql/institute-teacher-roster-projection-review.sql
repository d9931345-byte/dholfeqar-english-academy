-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Minimal, automatically maintained teacher roster projection.
-- Depends on:
--   docs/sql/institute-phase1-foundation-review.sql (canonical membership)
--   docs/sql/institute-academic-organization-review.sql (classes/assignments)
--   docs/sql/institute-teacher-identity-roster-review.sql (teacher mapping)
-- The academic organization review intentionally no longer creates its own
-- incompatible student-only institute_memberships table.
-- The projection deliberately excludes student/guardian phone numbers,
-- home addresses, payment data, and application notes.

begin;

create table if not exists public.institute_teacher_roster (
  assignment_id uuid primary key
    references public.institute_student_subjects(id) on delete cascade,
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  membership_id uuid not null references public.institute_memberships(id) on delete restrict,
  student_name text not null,
  stage text not null
    check (stage in ('sixth_preparatory','third_intermediate')),
  class_id uuid references public.institute_classes(id) on delete set null,
  class_name text,
  subject_name text not null,
  refreshed_at timestamptz not null default now()
);

create index if not exists institute_teacher_roster_teacher_idx
  on public.institute_teacher_roster(teacher_id, stage, student_name);

alter table public.institute_teacher_roster enable row level security;
revoke all on public.institute_teacher_roster from public, anon, authenticated;
grant select on public.institute_teacher_roster to authenticated;

drop policy if exists institute_teacher_roster_manager_read
  on public.institute_teacher_roster;
create policy institute_teacher_roster_manager_read
  on public.institute_teacher_roster for select to authenticated
  using ((select public.is_institute_admin()));

drop policy if exists institute_teacher_roster_teacher_read
  on public.institute_teacher_roster;
create policy institute_teacher_roster_teacher_read
  on public.institute_teacher_roster for select to authenticated
  using (
    exists (
      select 1
        from public.institute_teacher_accounts a
        join public.institute_teachers t on t.id = a.teacher_id
        join public.institute_memberships tm
          on tm.teacher_id = a.teacher_id
         and tm.user_id = a.user_id
         and tm.membership_type = 'teacher'
         and tm.status = 'approved'
       where a.teacher_id = institute_teacher_roster.teacher_id
         and a.user_id = (select auth.uid())
         and a.is_active
         and t.is_active
    )
    and exists (
      select 1
        from public.institute_student_subjects s
        join public.institute_memberships m on m.id = s.membership_id
        join public.institute_applications ap on ap.id = m.application_id
        join public.institute_memberships tm
          on tm.teacher_id = s.teacher_id
         and tm.user_id = (select auth.uid())
         and tm.membership_type = 'teacher'
         and tm.status = 'approved'
         and tm.academic_year = m.academic_year
       where s.id = institute_teacher_roster.assignment_id
         and s.membership_id = institute_teacher_roster.membership_id
         and s.teacher_id = institute_teacher_roster.teacher_id
         and s.valid_to is null
         and s.status = 'active'
         and m.status = 'approved'
         and ap.status = 'approved'
    )
  );

-- Internal-only synchronizer. SECURITY DEFINER is confined to trigger
-- execution; no authenticated/anon caller receives EXECUTE permission.
-- It copies only the minimal columns needed by the teacher dashboard.
create or replace function public.institute_refresh_teacher_roster(
  p_membership_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  delete from public.institute_teacher_roster r
   where r.membership_id = p_membership_id
     and not exists (
       select 1
         from public.institute_student_subjects s
         join public.institute_memberships m on m.id = s.membership_id
         join public.institute_applications ap on ap.id = m.application_id
        where s.id = r.assignment_id
          and s.membership_id = p_membership_id
          and s.valid_to is null
          and s.status = 'active'
          and m.status = 'approved'
          and ap.status = 'approved'
     );

  insert into public.institute_teacher_roster (
    assignment_id, teacher_id, membership_id,
    student_name, stage, class_id, class_name, subject_name, refreshed_at
  )
  select
    s.id,
    s.teacher_id,
    m.id,
    ap.student_name,
    ap.stage,
    c.class_id,
    c.class_name,
    sub.subject_name,
    now()
  from public.institute_student_subjects s
  join public.institute_memberships m on m.id = s.membership_id
  join public.institute_applications ap on ap.id = m.application_id
  join public.institute_subjects sub on sub.id = s.subject_id
  left join lateral (
    select cls.id as class_id, cls.class_name
      from public.institute_class_assignments ca
      join public.institute_classes cls on cls.id = ca.class_id
     where ca.membership_id = m.id
       and ca.valid_to is null
     order by ca.valid_from desc
     limit 1
  ) c on true
  where s.membership_id = p_membership_id
    and s.valid_to is null
    and s.status = 'active'
    and m.status = 'approved'
    and ap.status = 'approved'
  on conflict (assignment_id) do update
    set teacher_id = excluded.teacher_id,
        membership_id = excluded.membership_id,
        student_name = excluded.student_name,
        stage = excluded.stage,
        class_id = excluded.class_id,
        class_name = excluded.class_name,
        subject_name = excluded.subject_name,
        refreshed_at = now();
end;
$function$;

revoke all on function public.institute_refresh_teacher_roster(uuid)
  from public, anon, authenticated;

create or replace function public.institute_teacher_roster_assignment_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_membership_id uuid;
begin
  if tg_op = 'DELETE' then
    perform public.institute_refresh_teacher_roster(old.membership_id);
    return old;
  end if;

  perform public.institute_refresh_teacher_roster(new.membership_id);
  if tg_op = 'UPDATE' and old.membership_id is distinct from new.membership_id then
    perform public.institute_refresh_teacher_roster(old.membership_id);
  end if;
  return new;
end;
$function$;

revoke all on function public.institute_teacher_roster_assignment_trigger()
  from public, anon, authenticated;

drop trigger if exists institute_roster_after_subject_assignment
  on public.institute_student_subjects;
create trigger institute_roster_after_subject_assignment
after insert or update or delete on public.institute_student_subjects
for each row execute function public.institute_teacher_roster_assignment_trigger();

drop trigger if exists institute_roster_after_class_assignment
  on public.institute_class_assignments;
create trigger institute_roster_after_class_assignment
after insert or update or delete on public.institute_class_assignments
for each row execute function public.institute_teacher_roster_assignment_trigger();

-- Refresh a student's projection when the canonical membership is
-- suspended, archived, or re-approved. RLS independently rechecks the live
-- membership and assignment state, so stale projection rows never grant access.
create or replace function public.institute_teacher_roster_membership_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform public.institute_refresh_teacher_roster(new.id);
  return new;
end;
$function$;

revoke all on function public.institute_teacher_roster_membership_trigger()
  from public, anon, authenticated;

drop trigger if exists institute_roster_after_membership_change
  on public.institute_memberships;
create trigger institute_roster_after_membership_change
after update of status on public.institute_memberships
for each row execute function public.institute_teacher_roster_membership_trigger();

-- Refresh all memberships for an application if its display-safe student
-- details or approval status are corrected by the manager.
create or replace function public.institute_teacher_roster_application_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_membership_id uuid;
begin
  for v_membership_id in
    select m.id
      from public.institute_memberships m
     where m.application_id = new.id
  loop
    perform public.institute_refresh_teacher_roster(v_membership_id);
  end loop;
  return new;
end;
$function$;

revoke all on function public.institute_teacher_roster_application_trigger()
  from public, anon, authenticated;

drop trigger if exists institute_roster_after_application_change
  on public.institute_applications;
create trigger institute_roster_after_application_change
after update of student_name, stage, status on public.institute_applications
for each row execute function public.institute_teacher_roster_application_trigger();

-- Backfill existing approved assignments when this review migration is
-- eventually approved and applied.
do $block$
declare
  v_membership_id uuid;
begin
  for v_membership_id in
    select distinct membership_id
      from public.institute_student_subjects
  loop
    perform public.institute_refresh_teacher_roster(v_membership_id);
  end loop;
end;
$block$;

commit;

-- Required verification before production:
-- 1. Teacher A reads only rows mapped to Teacher A's auth.uid().
-- 2. Teacher A cannot read Teacher B's roster by changing filters/IDs.
-- 3. Pending/rejected applications and paused/completed/history assignments
--    are absent from the roster.
-- 4. A manager-approved assignment appears without teacher-side data entry.
-- 5. Reassignment removes the old current row and exposes the new teacher row;
--    historical assignment data remains in institute_student_subjects.
-- 6. Class allocation/reallocation updates class_name automatically.
-- 7. No guardian phone, student phone, home address, payment or manager note
--    exists in this projection.
-- 8. Verify trigger behavior for UPDATE and DELETE, and concurrent transfers.
-- 9. Verify the trigger owner and function privileges in the target project.
-- 10. Suspend/archive/re-approve a membership and verify roster access is revoked/restored immediately, independent of projection refresh timing.\n-- 11. Deactivate a teacher record or mapping, or suspend the teacher membership, and verify roster access is revoked.\n-- 12. This file is a proposal only; do not run on production without approval.

-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Teacher identity mapping and least-privilege roster foundation.
-- Depends on docs/sql/institute-academic-organization-review.sql.
-- No production objects are changed by committing this file.

begin;

-- One explicit Auth identity per teacher record. Only a manager can create
-- or change this mapping; a teacher cannot claim a teacher record.
create table if not exists public.institute_teacher_accounts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.institute_teachers(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists institute_teacher_accounts_one_active_teacher
  on public.institute_teacher_accounts(teacher_id) where is_active;
create unique index if not exists institute_teacher_accounts_one_active_user
  on public.institute_teacher_accounts(user_id) where is_active;

alter table public.institute_teacher_accounts enable row level security;
revoke all on public.institute_teacher_accounts from public, anon, authenticated;
-- Client writes are permitted only through the manager RLS policy below.
-- Teachers and ordinary authenticated users still cannot write any row.
grant select, insert, update, delete on public.institute_teacher_accounts to authenticated;

drop policy if exists institute_teacher_accounts_manager_all
  on public.institute_teacher_accounts;
create policy institute_teacher_accounts_manager_all
  on public.institute_teacher_accounts for all to authenticated
  using ((select public.is_institute_admin()))
  with check ((select public.is_institute_admin()));

drop policy if exists institute_teacher_accounts_read_own
  on public.institute_teacher_accounts;
create policy institute_teacher_accounts_read_own
  on public.institute_teacher_accounts for select to authenticated
  using (
    user_id = (select auth.uid())
    and is_active
    and exists (
      select 1
        from public.institute_teachers t
       where t.id = institute_teacher_accounts.teacher_id
         and t.is_active
    )
  );

-- Helper checks a teacher's identity against the mapping table.
-- SECURITY INVOKER is intentional: the caller must have SELECT on their own
-- mapping row and the mapping table RLS policy remains in force.
create or replace function public.is_institute_teacher()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select exists (
    select 1
      from public.institute_teacher_accounts a
     where a.user_id = (select auth.uid())
       and a.is_active
  );
$function$;

revoke all on function public.is_institute_teacher() from public, anon;
grant execute on function public.is_institute_teacher() to authenticated;

-- Teachers can read only their own current assignments. Managers retain
-- manager-only full access through the existing manager policy.
drop policy if exists institute_student_subjects_teacher_read
  on public.institute_student_subjects;
create policy institute_student_subjects_teacher_read
  on public.institute_student_subjects for select to authenticated
  using (
    valid_to is null
    and status = 'active'
    and exists (
      select 1
        from public.institute_teacher_accounts a
       where a.teacher_id = institute_student_subjects.teacher_id
         and a.user_id = (select auth.uid())
         and a.is_active
    )
  );

-- A teacher can read only the membership IDs attached to their current
-- assignments. This is deliberately not a grant to student application data.
drop policy if exists institute_memberships_teacher_read
  on public.institute_memberships;
create policy institute_memberships_teacher_read
  on public.institute_memberships for select to authenticated
  using (
    status = 'approved'
    and exists (
      select 1
        from public.institute_student_subjects s
        join public.institute_teacher_accounts a
          on a.teacher_id = s.teacher_id
       where s.membership_id = institute_memberships.id
         and s.valid_to is null
         and s.status = 'active'
         and a.user_id = (select auth.uid())
         and a.is_active
    )
  );

-- IMPORTANT DATA-MINIMIZATION GATE:
-- Do not grant teachers SELECT on institute_applications. That table contains
-- home addresses and guardian details. The teacher roster must expose only a
-- minimal projection (student name, stage, class label, subject) after a
-- separate review of column-level grants or a narrowly scoped read endpoint.
-- Do not solve this by granting table-wide SELECT to teachers.
--
-- No INSERT/UPDATE/DELETE policies are added for teachers. Final assignments
-- remain manager-controlled through the reviewed manager RPC.
--
-- Mapping changes must be manager-mediated and audited. A future manager RPC
-- should validate that teacher_id is active, user_id is a real auth identity,
-- and no other active mapping conflicts before insert/update.

commit;

-- Manual verification before production:
-- A. Manager can create one mapping; teacher cannot create or alter any mapping.
-- B. Teacher A sees only assignment rows where teacher_id maps to their auth.uid().
-- C. Teacher A cannot read Teacher B's assignment or membership IDs.
-- D. A paused, completed, or historical assignment is not in the current roster.
-- E. An unrelated authenticated user sees no teacher mapping or roster rows.
-- F. No teacher can SELECT institute_applications, guardian phones, or home addresses.
-- G. Existing manager policies continue to allow manager review/allocation.

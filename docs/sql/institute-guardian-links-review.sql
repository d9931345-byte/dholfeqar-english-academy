-- GEEL AL-MUSTAQBAL INSTITUTE
-- REVIEW-ONLY: verified guardian-to-student links.
-- Do not apply to production until the full institute membership schema,
-- RLS test identities, and manager workflow have been reviewed and approved.
-- This file assumes public.institute_memberships already exists with:
-- id, user_id, academic_year, membership_type, status, and public.is_institute_admin().

begin;

create table if not exists public.institute_guardian_links (
  id uuid primary key default gen_random_uuid(),
  guardian_membership_id uuid not null
    references public.institute_memberships(id) on delete restrict,
  student_membership_id uuid not null
    references public.institute_memberships(id) on delete restrict,
  relationship_label text,
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'revoked')),
  verified_by uuid references auth.users(id) on delete restrict,
  verified_at timestamptz,
  revoked_by uuid references auth.users(id) on delete restrict,
  revoked_at timestamptz,
  manager_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint institute_guardian_link_not_self
    check (guardian_membership_id <> student_membership_id),
  constraint institute_guardian_link_verification_state check (
    (status = 'verified' and verified_by is not null and verified_at is not null
      and revoked_by is null and revoked_at is null)
    or
    (status = 'pending' and verified_by is null and verified_at is null
      and revoked_by is null and revoked_at is null)
    or
    (status = 'revoked' and revoked_by is not null and revoked_at is not null)
  )
);

create unique index if not exists institute_guardian_student_pair_unique
  on public.institute_guardian_links(guardian_membership_id, student_membership_id);
create index if not exists institute_guardian_links_guardian_status_idx
  on public.institute_guardian_links(guardian_membership_id, status);
create index if not exists institute_guardian_links_student_status_idx
  on public.institute_guardian_links(student_membership_id, status);

-- Validate both ends against the independent institute membership model.
-- The manager is the only role allowed to write links; RLS below enforces this.
create or replace function public.institute_validate_guardian_link()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_guardian public.institute_memberships%rowtype;
  v_student public.institute_memberships%rowtype;
begin
  select * into v_guardian
    from public.institute_memberships
   where id = new.guardian_membership_id
     and membership_type = 'guardian'
     and status = 'approved';

  if not found then
    raise exception 'An approved guardian membership is required';
  end if;

  select * into v_student
    from public.institute_memberships
   where id = new.student_membership_id
     and membership_type = 'student'
     and status = 'approved';

  if not found then
    raise exception 'An approved student membership is required';
  end if;

  if v_guardian.academic_year <> v_student.academic_year then
    raise exception 'Guardian and student memberships must belong to the same academic year';
  end if;

  if v_guardian.user_id = v_student.user_id then
    raise exception 'A user cannot be linked as their own guardian';
  end if;

  if new.status = 'verified' and (
    new.verified_by is null or new.verified_at is null
  ) then
    raise exception 'Verified links require manager identity and timestamp';
  end if;

  if new.status = 'revoked' and (
    new.revoked_by is null or new.revoked_at is null
  ) then
    raise exception 'Revoked links require manager identity and timestamp';
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function public.institute_validate_guardian_link() from public, anon, authenticated;

drop trigger if exists institute_guardian_link_validate on public.institute_guardian_links;
create trigger institute_guardian_link_validate
before insert or update on public.institute_guardian_links
for each row execute function public.institute_validate_guardian_link();

alter table public.institute_guardian_links enable row level security;
revoke all on public.institute_guardian_links from public, anon, authenticated;
grant select, insert, update, delete on public.institute_guardian_links to authenticated;

drop policy if exists institute_guardian_links_manager_select on public.institute_guardian_links;
create policy institute_guardian_links_manager_select
on public.institute_guardian_links for select to authenticated
using ((select public.is_institute_admin()));

drop policy if exists institute_guardian_links_manager_insert on public.institute_guardian_links;
create policy institute_guardian_links_manager_insert
on public.institute_guardian_links for insert to authenticated
with check ((select public.is_institute_admin()));

drop policy if exists institute_guardian_links_manager_update on public.institute_guardian_links;
create policy institute_guardian_links_manager_update
on public.institute_guardian_links for update to authenticated
using ((select public.is_institute_admin()))
with check ((select public.is_institute_admin()));

drop policy if exists institute_guardian_links_manager_delete on public.institute_guardian_links;
create policy institute_guardian_links_manager_delete
on public.institute_guardian_links for delete to authenticated
using ((select public.is_institute_admin()));

-- A user may read only their own approved institute membership so the
-- relationship checks in the link policies can resolve without exposing
-- another student's or guardian's membership.
grant select on public.institute_memberships to authenticated;
drop policy if exists institute_memberships_select_own_or_admin on public.institute_memberships;
create policy institute_memberships_select_own_or_admin
on public.institute_memberships for select to authenticated
using (
  user_id = (select auth.uid())
  or (select public.is_institute_admin())
);

-- Guardians and students receive read-only access to verified links that
-- directly involve their own approved membership. They cannot create or
-- approve links by changing their profile or phone number.
drop policy if exists institute_guardian_links_guardian_read on public.institute_guardian_links;
create policy institute_guardian_links_guardian_read
on public.institute_guardian_links for select to authenticated
using (
  status = 'verified'
  and exists (
    select 1 from public.institute_memberships gm
    where gm.id = institute_guardian_links.guardian_membership_id
      and gm.user_id = (select auth.uid())
      and gm.membership_type = 'guardian'
      and gm.status = 'approved'
  )
);

drop policy if exists institute_guardian_links_student_read on public.institute_guardian_links;
create policy institute_guardian_links_student_read
on public.institute_guardian_links for select to authenticated
using (
  status = 'verified'
  and exists (
    select 1 from public.institute_memberships sm
    where sm.id = institute_guardian_links.student_membership_id
      and sm.user_id = (select auth.uid())
      and sm.membership_type = 'student'
      and sm.status = 'approved'
  )
);

commit;

-- Required tests before production:
-- 1. anon cannot select/insert/update/delete.
-- 2. unrelated authenticated user sees zero rows and cannot write.
-- 3. guardian sees only verified links for their own guardian membership.
-- 4. student sees only verified links for their own student membership.
-- 5. guardian cannot read another guardian's child or a pending/revoked link.
-- 6. student cannot read another student's link.
-- 7. non-manager cannot insert, verify, revoke, or delete a link.
-- 8. manager cannot link a student membership as guardian or vice versa.
-- 9. reject unapproved memberships, cross-year pairs, and self-links.
-- 10. revocation removes guardian/student read access immediately.
-- 11. verify that a manager-only policy on memberships lets the trigger validate
--     both memberships without granting broad membership reads to the client.
-- 12. Add pgTAP tests with distinct manager, guardian A/B, student A/B, and
--     unrelated user identities. Do not treat this design file as tested.

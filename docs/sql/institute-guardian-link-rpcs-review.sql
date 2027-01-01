-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Guardian-link lifecycle RPCs. Depends on:
--   institute_memberships
--   institute_guardian_student_links
--   public.is_institute_admin()
-- Client table access remains revoked; only these narrow RPCs are granted.
-- No student data is returned by these functions.

begin;

create or replace function public.institute_request_guardian_link(
  p_student_membership_id uuid,
  p_relationship text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_guardian public.institute_memberships%rowtype;
  v_student public.institute_memberships%rowtype;
  v_link_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_student_membership_id is null then
    raise exception 'Student membership is required' using errcode = '22023';
  end if;
  if p_relationship not in ('father','mother','guardian','other') then
    raise exception 'Unsupported relationship' using errcode = '22023';
  end if;

  -- Serialize duplicate submissions for this exact guardian/student pair.
  perform pg_advisory_xact_lock(hashtextextended(
    'institute-guardian-link:' || v_actor::text || ':' || p_student_membership_id::text, 0
  ));

  select * into v_guardian
    from public.institute_memberships m
   where m.user_id = v_actor
     and m.membership_type = 'guardian'
     and m.status = 'approved'
   order by m.academic_year desc
   limit 1
   for update;
  if not found then
    raise exception 'Approved guardian membership not found' using errcode = '42501';
  end if;

  select * into v_student
    from public.institute_memberships m
   where m.id = p_student_membership_id
     and m.membership_type = 'student'
     and m.status = 'approved'
     and m.academic_year = v_guardian.academic_year
   for update;
  if not found then
    -- Deliberately generic: do not disclose whether an unrelated membership exists.
    raise exception 'Student membership is not eligible for linking' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.institute_guardian_student_links l
     where l.guardian_membership_id = v_guardian.id
       and l.student_membership_id = v_student.id
       and l.status = 'verified'
       and l.valid_to is null
  ) then
    raise exception 'This guardian link is already verified';
  end if;

  select l.id into v_link_id
    from public.institute_guardian_student_links l
   where l.guardian_membership_id = v_guardian.id
     and l.student_membership_id = v_student.id
     and l.status = 'pending'
   order by l.created_at desc
   limit 1
   for update;

  if v_link_id is not null then
    return v_link_id;
  end if;

  insert into public.institute_guardian_student_links (
    guardian_membership_id, student_membership_id, relationship,
    status, requested_by
  ) values (
    v_guardian.id, v_student.id, p_relationship, 'pending', v_actor
  ) returning id into v_link_id;

  return v_link_id;
end;
$function$;

create unique index if not exists institute_guardian_one_pending_link
  on public.institute_guardian_student_links(guardian_membership_id,student_membership_id)
  where status = 'pending';

create or replace function public.institute_review_guardian_link(
  p_link_id uuid,
  p_decision text,
  p_review_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_link public.institute_guardian_student_links%rowtype;
  v_guardian public.institute_memberships%rowtype;
  v_student public.institute_memberships%rowtype;
  v_now timestamptz := statement_timestamp();
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may review guardian links'
      using errcode = '42501';
  end if;
  if p_decision not in ('verified','rejected') then
    raise exception 'Decision must be verified or rejected' using errcode = '22023';
  end if;

  select * into v_link
    from public.institute_guardian_student_links
   where id = p_link_id
   for update;
  if not found then
    raise exception 'Guardian link request not found' using errcode = 'P0002';
  end if;
  if v_link.status <> 'pending' then
    raise exception 'Only pending guardian links can be reviewed';
  end if;

  select * into v_guardian from public.institute_memberships
   where id = v_link.guardian_membership_id for update;
  select * into v_student from public.institute_memberships
   where id = v_link.student_membership_id for update;

  if v_guardian.id is null or v_student.id is null
     or v_guardian.membership_type <> 'guardian'
     or v_student.membership_type <> 'student'
     or v_guardian.status <> 'approved'
     or v_student.status <> 'approved'
     or v_guardian.academic_year <> v_student.academic_year then
    raise exception 'Guardian/student memberships are no longer eligible';
  end if;

  if p_decision = 'verified' and exists (
    select 1 from public.institute_guardian_student_links l
     where l.guardian_membership_id = v_link.guardian_membership_id
       and l.student_membership_id = v_link.student_membership_id
       and l.status = 'verified' and l.valid_to is null
  ) then
    raise exception 'An active verified link already exists';
  end if;

  update public.institute_guardian_student_links
     set status = p_decision,
         reviewed_by = v_actor,
         reviewed_at = v_now,
         review_note = nullif(left(btrim(coalesce(p_review_note,'')),1000),''),
         valid_from = case when p_decision = 'verified' then v_now else null end,
         valid_to = case when p_decision = 'rejected' then v_now else null end,
         updated_at = v_now
   where id = v_link.id;
end;
$function$;

create or replace function public.institute_revoke_guardian_link(
  p_link_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_link public.institute_guardian_student_links%rowtype;
  v_now timestamptz := statement_timestamp();
begin
  if v_actor is null or not (select public.is_institute_admin()) then
    raise exception 'Only an institute manager may revoke guardian links'
      using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason,'')),'') is null then
    raise exception 'A revocation reason is required' using errcode = '22023';
  end if;

  select * into v_link
    from public.institute_guardian_student_links
   where id = p_link_id
   for update;
  if not found then
    raise exception 'Guardian link not found' using errcode = 'P0002';
  end if;
  if v_link.status <> 'verified' or v_link.valid_to is not null then
    raise exception 'Only a current verified link can be revoked';
  end if;

  update public.institute_guardian_student_links
     set status = 'revoked',
         reviewed_by = v_actor,
         reviewed_at = v_now,
         review_note = left(btrim(p_reason),1000),
         valid_to = v_now,
         updated_at = v_now
   where id = v_link.id;
end;
$function$;

revoke all on function public.institute_request_guardian_link(uuid,text)
  from public, anon;
grant execute on function public.institute_request_guardian_link(uuid,text)
  to authenticated;
revoke all on function public.institute_review_guardian_link(uuid,text,text)
  from public, anon;
grant execute on function public.institute_review_guardian_link(uuid,text,text)
  to authenticated;
revoke all on function public.institute_revoke_guardian_link(uuid,text)
  from public, anon;
grant execute on function public.institute_revoke_guardian_link(uuid,text)
  to authenticated;

-- Acceptance requirements:
-- * request function only operates on caller's approved guardian membership;
-- * review/revoke are manager-only and audited by reviewed_by/reviewed_at/note;
-- * no direct table writes or reads are granted to clients;
-- * guardian read views must independently require status='verified',
--   valid_to IS NULL, approved memberships, and exact auth.uid() mapping;
-- * test duplicate/concurrent requests and verification in an isolated project.
rollback;

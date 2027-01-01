-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Manager-only read models for teacher account mappings and guardian-link queue.
begin;

create or replace function public.institute_list_manager_teacher_accounts_v2()
returns table (
  mapping_id uuid, teacher_id uuid, teacher_name text, subject text,
  user_id uuid, is_active boolean, created_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  return query
  select a.id, a.teacher_id, t.full_name, t.subject, a.user_id, a.is_active, a.created_at
    from public.institute_teacher_accounts a
    join public.institute_teachers t on t.id = a.teacher_id
   order by a.created_at desc, a.id;
end;
$function$;

create or replace function public.institute_list_manager_guardian_links_v2(
  p_status text default 'pending', p_limit integer default 200
)
returns table (
  link_id uuid, guardian_membership_id uuid, student_membership_id uuid,
  guardian_name text, guardian_user_id uuid, student_name text,
  relationship text, status text, created_at timestamptz,
  review_note text
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  if p_status not in ('pending','verified','rejected','revoked','all') then
    raise exception 'Invalid guardian-link status';
  end if;
  return query
  select l.id, l.guardian_membership_id, l.student_membership_id,
         coalesce(nullif(btrim(gp.full_name),''), 'ولي أمر'),
         gm.user_id, app.student_name, l.relationship, l.status,
         l.created_at, l.review_note
    from public.institute_guardian_student_links l
    join public.institute_memberships gm on gm.id = l.guardian_membership_id
    join public.institute_memberships sm on sm.id = l.student_membership_id
    left join public.profiles gp on gp.id = gm.user_id
    left join public.institute_applications app on app.id = sm.application_id
   where p_status = 'all' or l.status = p_status
   order by l.created_at desc, l.id
   limit greatest(1, least(coalesce(p_limit,200),500));
end;
$function$;

revoke all on function public.institute_list_manager_teacher_accounts_v2() from public, anon;
revoke all on function public.institute_list_manager_guardian_links_v2(text,integer) from public, anon;
grant execute on function public.institute_list_manager_teacher_accounts_v2() to authenticated;
grant execute on function public.institute_list_manager_guardian_links_v2(text,integer) to authenticated;

commit;

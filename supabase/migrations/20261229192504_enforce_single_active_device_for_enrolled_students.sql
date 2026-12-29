create table if not exists public.student_active_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  updated_at timestamptz not null default now()
);

alter table public.student_active_sessions enable row level security;
revoke all on public.student_active_sessions from anon, authenticated;
grant select on public.student_active_sessions to authenticated;
grant all on public.student_active_sessions to service_role;

drop policy if exists "Students read own active session" on public.student_active_sessions;
create policy "Students read own active session"
on public.student_active_sessions
for select to authenticated
using (user_id = (select auth.uid()));

insert into public.student_active_sessions (user_id, session_id, updated_at)
select distinct on (s.user_id) s.user_id, s.id, now()
from auth.sessions s
join public.profiles p on p.id = s.user_id
join public.enrollments e on e.student_id = s.user_id
where p.role = 'student'
  and p.approval_status = 'approved'
  and e.status = 'active'
  and (e.starts_at is null or e.starts_at <= now())
  and (e.ends_at is null or e.ends_at > now())
order by s.user_id, s.updated_at desc nulls last, s.created_at desc
on conflict (user_id) do update
set session_id = excluded.session_id, updated_at = excluded.updated_at;

drop policy if exists "approved students read enrolled lessons" on public.lessons;
create policy "approved students read enrolled lessons"
on public.lessons
for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'student'
      and p.approval_status = 'approved'
  )
  and exists (
    select 1 from public.enrollments e
    where e.course_id = lessons.course_id
      and e.student_id = (select auth.uid())
      and e.status = 'active'
  )
  and exists (
    select 1 from public.student_active_sessions s
    where s.user_id = (select auth.uid())
      and s.session_id = ((select auth.jwt())->>'session_id')::uuid
  )
);

drop policy if exists "Enrolled students read course files" on storage.objects;
create policy "Enrolled students read course files"
on storage.objects
for select to authenticated
using (
  bucket_id = 'academy-files'
  and (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'admin'
    )
    or (
      exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid())
          and p.role = 'student'
          and p.approval_status = 'approved'
      )
      and exists (
        select 1 from public.enrollments e
        where e.student_id = (select auth.uid())
          and e.course_id::text = (storage.foldername(objects.name))[1]
          and e.status = 'active'
          and (e.starts_at is null or e.starts_at <= now())
          and (e.ends_at is null or e.ends_at > now())
      )
      and exists (
        select 1 from public.student_active_sessions s
        where s.user_id = (select auth.uid())
          and s.session_id = ((select auth.jwt())->>'session_id')::uuid
      )
    )
  )
);

drop policy if exists "course videos read access" on storage.objects;
create policy "course videos read access"
on storage.objects
for select to authenticated
using (
  bucket_id = 'course-videos'
  and (
    is_admin()
    or (
      (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and exists (
        select 1
        from public.profiles p
        join public.enrollments e on e.student_id = p.id
        where p.id = (select auth.uid())
          and p.role = 'student'
          and p.approval_status = 'approved'
          and e.course_id = ((storage.foldername(objects.name))[1])::uuid
          and e.status = 'active'
          and (e.starts_at is null or e.starts_at <= now())
          and (e.ends_at is null or e.ends_at > now())
      )
      and exists (
        select 1 from public.student_active_sessions s
        where s.user_id = (select auth.uid())
          and s.session_id = ((select auth.jwt())->>'session_id')::uuid
      )
    )
  )
);
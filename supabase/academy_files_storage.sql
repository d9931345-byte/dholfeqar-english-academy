-- Private storage for academy PDFs and images
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('academy-files', 'academy-files', false, 20971520,
  array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 20971520,
  allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp'];

drop policy if exists "Academy admins upload files" on storage.objects;
create policy "Academy admins upload files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'academy-files'
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

drop policy if exists "Academy admins update files" on storage.objects;
create policy "Academy admins update files"
on storage.objects for update to authenticated
using (
  bucket_id = 'academy-files'
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
)
with check (
  bucket_id = 'academy-files'
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

drop policy if exists "Academy admins delete files" on storage.objects;
create policy "Academy admins delete files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'academy-files'
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

drop policy if exists "Enrolled students read course files" on storage.objects;
create policy "Enrolled students read course files"
on storage.objects for select to authenticated
using (
  bucket_id = 'academy-files'
  and (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
    or (
      exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student' and p.approval_status = 'approved')
      and exists (
        select 1 from public.enrollments e
        where e.student_id = auth.uid()
          and e.course_id::text = (storage.foldername(name))[1]
          and e.status = 'active'
      )
    )
  )
);

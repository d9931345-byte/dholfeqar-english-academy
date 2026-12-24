-- Standalone academy materials library, organized by school stage
create table if not exists public.academy_materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  stage text not null check (stage in ('السادس الإعدادي','الخامس الإعدادي','الثالث المتوسط')),
  subject text,
  file_path text not null,
  file_type text not null check (file_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  created_at timestamptz not null default now()
);

alter table public.academy_materials enable row level security;

drop policy if exists "Public can view academy materials" on public.academy_materials;
create policy "Public can view academy materials"
on public.academy_materials for select to anon, authenticated using (true);

drop policy if exists "Admins manage academy materials" on public.academy_materials;
create policy "Admins manage academy materials"
on public.academy_materials for all to authenticated
using (exists (select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (exists (select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

drop policy if exists "Public read standalone academy materials" on storage.objects;
create policy "Public read standalone academy materials"
on storage.objects for select to anon, authenticated
using (bucket_id='academy-files' and (storage.foldername(name))[1]='library');

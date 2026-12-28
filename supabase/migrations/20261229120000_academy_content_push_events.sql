-- Idempotency guard for automatic content-published push notifications.
create table if not exists public.academy_content_push_events (
  event_key text primary key,
  content_type text not null check (content_type in ('lesson','material','quick_question','academy_exam','course_exam')),
  entity_id uuid not null,
  target_grade text not null check (target_grade in ('السادس الإعدادي','الخامس الإعدادي','الثالث المتوسط')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.academy_content_push_events enable row level security;
revoke all on table public.academy_content_push_events from anon, authenticated;
grant all on table public.academy_content_push_events to service_role;

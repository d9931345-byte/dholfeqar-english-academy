-- DHOLFEQAR ENGLISH ACADEMY: Public quick questions, polls and points
-- Run this file once in Supabase SQL Editor.

create table if not exists public.quick_questions (
 id uuid primary key default gen_random_uuid(),
 question_text text not null,
 question_type text not null check(question_type in ('quiz','poll')),
 options jsonb not null check(jsonb_typeof(options)='array' and jsonb_array_length(options) between 2 and 8),
 allow_multiple boolean not null default false,
 points integer not null default 5 check(points between 0 and 100),
 is_published boolean not null default false,
 closes_at timestamptz,
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id) on delete set null
);
-- Correct answers are kept in a private table and are never exposed to public readers.
create table if not exists public.quick_question_answers (
 question_id uuid primary key references public.quick_questions(id) on delete cascade,
 correct_options integer[] not null check(cardinality(correct_options)>0)
);
create table if not exists public.quick_question_votes (
 id uuid primary key default gen_random_uuid(),
 question_id uuid not null references public.quick_questions(id) on delete cascade,
 user_id uuid references auth.users(id) on delete cascade,
 visitor_token text,
 selected_options integer[] not null,
 is_correct boolean not null default false,
 points_awarded integer not null default 0,
 created_at timestamptz not null default now(),
 constraint quick_vote_identity check((user_id is not null and visitor_token is null) or (user_id is null and visitor_token is not null))
);
create unique index if not exists quick_vote_one_user_per_question on public.quick_question_votes(question_id,user_id) where user_id is not null;
create unique index if not exists quick_vote_one_visitor_per_question on public.quick_question_votes(question_id,visitor_token) where user_id is null;
create table if not exists public.quick_question_scores (
 user_id uuid primary key references auth.users(id) on delete cascade,
 points integer not null default 0,
 correct_answers integer not null default 0,
 updated_at timestamptz not null default now()
);
alter table public.quick_questions enable row level security;
alter table public.quick_question_answers enable row level security;
alter table public.quick_question_votes enable row level security;
alter table public.quick_question_scores enable row level security;
drop policy if exists "Public read published quick questions" on public.quick_questions;
create policy "Public read published quick questions" on public.quick_questions for select using(is_published=true or public.is_admin());
drop policy if exists "Admins manage quick questions" on public.quick_questions;
create policy "Admins manage quick questions" on public.quick_questions for all using(public.is_admin()) with check(public.is_admin());
drop policy if exists "Admins manage quick question answers" on public.quick_question_answers;
create policy "Admins manage quick question answers" on public.quick_question_answers for all using(public.is_admin()) with check(public.is_admin());
drop policy if exists "Users read own quick votes" on public.quick_question_votes;
create policy "Users read own quick votes" on public.quick_question_votes for select to authenticated using(user_id=auth.uid() or public.is_admin());
drop policy if exists "Students read own quick score" on public.quick_question_scores;
create policy "Students read own quick score" on public.quick_question_scores for select to authenticated using(user_id=auth.uid() or public.is_admin());

create or replace function public.submit_quick_question_answer(p_question_id uuid,p_selected_options integer[],p_visitor_token text default null)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare
 q public.quick_questions%rowtype;
 v_user uuid:=auth.uid();
 v_is_student boolean:=false;
 v_correct boolean:=false;
 v_awarded integer:=0;
 v_existing public.quick_question_votes%rowtype;
 v_total integer:=0;
 v_counts jsonb;
 v_correct_options integer[]:='{}';
begin
 select * into q from public.quick_questions where id=p_question_id and is_published=true;
 if not found then raise exception 'السؤال غير متاح'; end if;
 if q.closes_at is not null and q.closes_at<=now() then raise exception 'انتهى وقت المشاركة'; end if;
 if p_selected_options is null or cardinality(p_selected_options)=0 then raise exception 'اختر إجابة أولاً'; end if;
 if (not q.allow_multiple and cardinality(p_selected_options)<>1) or cardinality(p_selected_options)>jsonb_array_length(q.options) then raise exception 'عدد الاختيارات غير صالح'; end if;
 if exists(select 1 from unnest(p_selected_options) x where x<0 or x>=jsonb_array_length(q.options)) then raise exception 'اختيار غير صالح'; end if;
 if (select count(distinct x) from unnest(p_selected_options) x)<>cardinality(p_selected_options) then raise exception 'يوجد اختيار مكرر'; end if;
 if v_user is null and (p_visitor_token is null or length(p_visitor_token)<20 or length(p_visitor_token)>100) then raise exception 'تعذر التحقق من هوية المشاركة'; end if;
 if v_user is not null then
   select exists(select 1 from public.profiles where id=v_user and role='student' and approval_status='approved') into v_is_student;
   select * into v_existing from public.quick_question_votes where question_id=p_question_id and user_id=v_user;
 else
   select * into v_existing from public.quick_question_votes where question_id=p_question_id and visitor_token=p_visitor_token and user_id is null;
 end if;
 if v_existing.id is not null then
   return jsonb_build_object('already_voted',true,'selected_options',v_existing.selected_options,'is_correct',v_existing.is_correct,'points_awarded',v_existing.points_awarded);
 end if;
 if q.question_type='quiz' then
   select correct_options into v_correct_options from public.quick_question_answers where question_id=p_question_id;
   if cardinality(v_correct_options)=0 then raise exception 'لم يحدد المدرّس الإجابة الصحيحة بعد'; end if;
   v_correct:=(select array_agg(x order by x) from unnest(p_selected_options) x)=(select array_agg(x order by x) from unnest(v_correct_options) x);
 end if;
 if v_correct and v_is_student then v_awarded:=q.points; end if;
 insert into public.quick_question_votes(question_id,user_id,visitor_token,selected_options,is_correct,points_awarded)
 values(p_question_id,v_user,case when v_user is null then p_visitor_token else null end,p_selected_options,v_correct,v_awarded);
 if v_awarded>0 then
   insert into public.quick_question_scores(user_id,points,correct_answers) values(v_user,v_awarded,1)
   on conflict(user_id) do update set points=public.quick_question_scores.points+excluded.points,correct_answers=public.quick_question_scores.correct_answers+1,updated_at=now();
 end if;
 select count(*) into v_total from public.quick_question_votes where question_id=p_question_id;
 select coalesce(jsonb_agg(jsonb_build_object('option_index',n,'votes',coalesce(c.cnt,0)) order by n),'[]'::jsonb) into v_counts
 from generate_series(0,jsonb_array_length(q.options)-1) n
 left join (select x as option_index,count(*) as cnt from public.quick_question_votes v cross join lateral unnest(v.selected_options) x where v.question_id=p_question_id group by x) c on c.option_index=n;
 return jsonb_build_object('already_voted',false,'selected_options',p_selected_options,'is_correct',v_correct,'correct_options',case when q.question_type='quiz' then to_jsonb(v_correct_options) else '[]'::jsonb end,'points_awarded',v_awarded,'total_votes',v_total,'counts',v_counts);
end; $$;

create or replace function public.get_quick_question_state(p_question_id uuid,p_visitor_token text default null)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare
 q public.quick_questions%rowtype;
 v_user uuid:=auth.uid();
 v_vote public.quick_question_votes%rowtype;
 v_total integer;
 v_counts jsonb;
 v_correct_options integer[]:='{}';
begin
 select * into q from public.quick_questions where id=p_question_id and is_published=true;
 if not found then raise exception 'السؤال غير متاح'; end if;
 if v_user is not null then select * into v_vote from public.quick_question_votes where question_id=p_question_id and user_id=v_user;
 else select * into v_vote from public.quick_question_votes where question_id=p_question_id and visitor_token=p_visitor_token and user_id is null; end if;
 if v_vote.id is not null and q.question_type='quiz' then select correct_options into v_correct_options from public.quick_question_answers where question_id=p_question_id; end if;
 select count(*) into v_total from public.quick_question_votes where question_id=p_question_id;
 select coalesce(jsonb_agg(jsonb_build_object('option_index',n,'votes',coalesce(c.cnt,0)) order by n),'[]'::jsonb) into v_counts
 from generate_series(0,jsonb_array_length(q.options)-1) n
 left join (select x as option_index,count(*) as cnt from public.quick_question_votes v cross join lateral unnest(v.selected_options) x where v.question_id=p_question_id group by x) c on c.option_index=n;
 return jsonb_build_object('has_voted',v_vote.id is not null,'selected_options',coalesce(to_jsonb(v_vote.selected_options),'[]'::jsonb),'is_correct',coalesce(v_vote.is_correct,false),'correct_options',case when v_vote.id is not null and q.question_type='quiz' then to_jsonb(v_correct_options) else '[]'::jsonb end,'points_awarded',coalesce(v_vote.points_awarded,0),'total_votes',v_total,'counts',v_counts,'closed',q.closes_at is not null and q.closes_at<=now());
end; $$;

create or replace function public.get_quick_question_leaderboard()
returns jsonb language sql security definer set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object('rank',rank_no,'name',display_name,'points',points,'correct_answers',correct_answers) order by rank_no),'[]'::jsonb)
 from (
  select row_number() over(order by s.points desc,s.correct_answers desc,s.updated_at asc) rank_no,
   coalesce(split_part(nullif(trim(p.full_name),''),' ',1),'طالب') || ' •••' display_name,
   s.points,s.correct_answers
  from public.quick_question_scores s join public.profiles p on p.id=s.user_id
  where p.role='student' and p.approval_status='approved'
  order by s.points desc,s.correct_answers desc,s.updated_at asc limit 20
 ) ranked;
$$;
grant select on public.quick_questions to anon,authenticated;
grant insert,update,delete on public.quick_questions to authenticated;
grant select,insert,update,delete on public.quick_question_answers to authenticated;
grant select on public.quick_question_votes to authenticated;
grant select on public.quick_question_scores to authenticated;

create or replace function public.admin_delete_quick_question(p_question_id uuid)
returns void language plpgsql security definer set search_path=public as $
begin
 if not public.is_admin() then raise exception 'غير مصرح'; end if;
 update public.quick_question_scores s
 set points=greatest(0,s.points-x.points_to_remove),
     correct_answers=greatest(0,s.correct_answers-x.correct_to_remove),
     updated_at=now()
 from (
   select user_id,sum(points_awarded)::integer points_to_remove,count(*) filter(where points_awarded>0)::integer correct_to_remove
   from public.quick_question_votes where question_id=p_question_id and user_id is not null
   group by user_id
 ) x where s.user_id=x.user_id;
 delete from public.quick_questions where id=p_question_id;
end; $;
grant execute on function public.admin_delete_quick_question(uuid) to authenticated;

grant execute on function public.submit_quick_question_answer(uuid,integer[],text) to anon,authenticated;
grant execute on function public.get_quick_question_state(uuid,text) to anon,authenticated;
grant execute on function public.get_quick_question_leaderboard() to anon,authenticated;

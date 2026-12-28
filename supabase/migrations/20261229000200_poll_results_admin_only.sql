create or replace function public.get_quick_question_state(
 p_question_id uuid,
 p_visitor_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','auth'
as $function$
declare
 q public.quick_questions%rowtype;
 v_user uuid := auth.uid();
 v_vote public.quick_question_votes%rowtype;
 v_total integer;
 v_counts jsonb;
 v_correct_options integer[] := '{}';
 v_is_admin boolean := false;
begin
 select exists(
  select 1 from public.profiles
  where id=v_user and role='admin'
 ) into v_is_admin;

 select * into q
 from public.quick_questions
 where id=p_question_id and is_published=true;

 if not found then raise exception 'السؤال غير متاح'; end if;

 if v_user is not null then
  select * into v_vote
  from public.quick_question_votes
  where question_id=p_question_id and user_id=v_user;
 else
  select * into v_vote
  from public.quick_question_votes
  where question_id=p_question_id
   and visitor_token=p_visitor_token and user_id is null;
 end if;

 if v_vote.id is not null and q.question_type='quiz' then
  select correct_options into v_correct_options
  from public.quick_question_answers
  where question_id=p_question_id;
 end if;

 select count(*) into v_total
 from public.quick_question_votes
 where question_id=p_question_id;

 select coalesce(
  jsonb_agg(
   jsonb_build_object(
    'option_index',n,
    'votes',coalesce(c.cnt,0)
   ) order by n
  ),'[]'::jsonb
 ) into v_counts
 from generate_series(0,jsonb_array_length(q.options)-1) n
 left join (
  select x as option_index,count(*) as cnt
  from public.quick_question_votes v
  cross join lateral unnest(v.selected_options) x
  where v.question_id=p_question_id
  group by x
 ) c on c.option_index=n;

 return jsonb_build_object(
  'has_voted',v_vote.id is not null,
  'selected_options',coalesce(to_jsonb(v_vote.selected_options),'[]'::jsonb),
  'is_correct',coalesce(v_vote.is_correct,false),
  'correct_options',
   case when v_vote.id is not null and q.question_type='quiz'
   then to_jsonb(v_correct_options) else '[]'::jsonb end,
  'points_awarded',coalesce(v_vote.points_awarded,0),
  'total_votes',case when q.question_type='poll' and not v_is_admin then 0 else v_total end,
  'counts',case when q.question_type='poll' and not v_is_admin then '[]'::jsonb else v_counts end,
  'closed',q.closes_at is not null and q.closes_at<=now()
 );
end;
$function$;

-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Manager class directory and guarded class lifecycle operations.
begin;

insert into public.institute_subjects(subject_name, stage, is_active)
select s.subject_name, st.stage, true
from (values
  ('اللغة الإنكليزية'),('الرياضيات'),('الفيزياء'),('الكيمياء'),
  ('الأحياء'),('اللغة العربية'),('التربية الإسلامية')
) as s(subject_name)
cross join (values ('sixth_preparatory'),('third_intermediate')) as st(stage)
on conflict (subject_name, stage) do nothing;

create or replace function public.institute_list_manager_classes_v2()
returns table (
  id uuid, academic_year text, stage text, gender text, branch text,
  class_name text, capacity integer, status text, created_at timestamptz,
  current_students bigint
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then
    raise exception 'Only an institute manager may view classes' using errcode = '42501';
  end if;
  return query
  select c.id, c.academic_year, c.stage, c.gender, c.branch, c.class_name,
         c.capacity, c.status, c.created_at,
         (select count(*) from public.institute_class_assignments a
           where a.class_id = c.id and a.valid_to is null)
    from public.institute_classes c
   order by c.academic_year desc, c.stage, c.gender, c.branch nulls first, c.class_name;
end;
$function$;

create or replace function public.institute_create_class_v2(
  p_academic_year text, p_stage text, p_gender text, p_branch text,
  p_class_name text, p_capacity integer default 25
)
returns uuid
language plpgsql security definer set search_path = ''
as $function$
declare v_id uuid;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  if p_stage not in ('sixth_preparatory','third_intermediate')
     or p_gender not in ('boys','girls')
     or (p_stage = 'sixth_preparatory' and p_branch not in ('scientific','literary'))
     or (p_stage = 'third_intermediate' and p_branch is not null)
     or p_capacity not between 1 and 60
     or char_length(btrim(coalesce(p_academic_year,''))) not between 4 and 20
     or char_length(btrim(coalesce(p_class_name,''))) not between 1 and 40 then
    raise exception 'Invalid class details';
  end if;
  insert into public.institute_classes(academic_year,stage,gender,branch,class_name,capacity,status)
  values (btrim(p_academic_year),p_stage,p_gender,p_branch,btrim(p_class_name),p_capacity,'active')
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.institute_set_class_capacity_v2(
  p_class_id uuid, p_capacity integer
)
returns void
language plpgsql security definer set search_path = ''
as $function$
declare v_count bigint;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  if p_capacity not between 1 and 60 then raise exception 'Capacity must be 1-60'; end if;
  perform 1 from public.institute_classes where id = p_class_id for update;
  if not found then raise exception 'Class not found' using errcode = 'P0002'; end if;
  select count(*) into v_count from public.institute_class_assignments
   where class_id = p_class_id and valid_to is null;
  if p_capacity < v_count then raise exception 'Capacity cannot be lower than current student count'; end if;
  update public.institute_classes set capacity = p_capacity, updated_at = statement_timestamp()
   where id = p_class_id;
end;
$function$;

create or replace function public.institute_set_class_status_v2(
  p_class_id uuid, p_status text
)
returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  if p_status not in ('active','inactive','archived') then raise exception 'Invalid class status'; end if;
  update public.institute_classes set status = p_status, updated_at = statement_timestamp()
   where id = p_class_id;
  if not found then raise exception 'Class not found' using errcode = 'P0002'; end if;
end;
$function$;

revoke all on function public.institute_list_manager_classes_v2() from public, anon;
revoke all on function public.institute_create_class_v2(text,text,text,text,text,integer) from public, anon;
revoke all on function public.institute_set_class_capacity_v2(uuid,integer) from public, anon;
revoke all on function public.institute_set_class_status_v2(uuid,text) from public, anon;
grant execute on function public.institute_list_manager_classes_v2() to authenticated;
grant execute on function public.institute_create_class_v2(text,text,text,text,text,integer) to authenticated;
grant execute on function public.institute_set_class_capacity_v2(uuid,integer) to authenticated;
grant execute on function public.institute_set_class_status_v2(uuid,text) to authenticated;

commit;

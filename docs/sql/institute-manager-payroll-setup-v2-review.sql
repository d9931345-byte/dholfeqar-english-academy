-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Atomic manager-only employee and frozen payroll-period creation.
begin;

create or replace function public.institute_create_employee_v2(
  p_full_name text, p_job_title text, p_default_salary_iqd integer default 250000
)
returns uuid
language plpgsql security definer set search_path = ''
as $function$
declare v_id uuid;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_full_name,''))) not between 2 and 160
     or char_length(btrim(coalesce(p_job_title,''))) not between 2 and 120
     or p_default_salary_iqd < 0 then
    raise exception 'Invalid employee details' using errcode = '22023';
  end if;
  insert into public.institute_employees(full_name,job_title,default_monthly_salary_iqd,is_active)
  values (btrim(p_full_name),btrim(p_job_title),p_default_salary_iqd,true)
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.institute_create_payroll_period_v2(
  p_employee_id uuid, p_pay_month date, p_salary_due_iqd integer default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $function$
declare v_employee public.institute_employees%rowtype; v_id uuid; v_due integer;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.institute_admins ia where ia.user_id = (select auth.uid())
  ) then raise exception 'Manager only' using errcode = '42501'; end if;
  if p_pay_month is null or extract(day from p_pay_month) <> 1 then
    raise exception 'Payroll month must be the first day of the month' using errcode = '22023';
  end if;
  select * into v_employee from public.institute_employees
   where id = p_employee_id and is_active for update;
  if not found then raise exception 'Active employee not found' using errcode = 'P0002'; end if;
  v_due := coalesce(p_salary_due_iqd,v_employee.default_monthly_salary_iqd);
  if v_due < 0 then raise exception 'Salary due cannot be negative'; end if;
  insert into public.institute_payroll_periods(employee_id,pay_month,salary_due_iqd,created_by)
  values (p_employee_id,p_pay_month,v_due,(select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$function$;

revoke all on function public.institute_create_employee_v2(text,text,integer) from public, anon;
revoke all on function public.institute_create_payroll_period_v2(uuid,date,integer) from public, anon;
grant execute on function public.institute_create_employee_v2(text,text,integer) to authenticated;
grant execute on function public.institute_create_payroll_period_v2(uuid,date,integer) to authenticated;

commit;

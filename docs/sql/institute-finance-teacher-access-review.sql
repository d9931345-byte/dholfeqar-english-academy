-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Teacher-only read access to the teacher's own financial entitlement.
-- Requires institute_teacher_accounts own-row SELECT policy and finance tables/views.
-- Does not expose institute share, other teachers, student-wide reports or expenses.

begin;

grant select on public.institute_teacher_earnings,
                public.institute_teacher_payouts,
                public.institute_teacher_payout_allocations
to authenticated;

drop policy if exists institute_teacher_earnings_read_own
  on public.institute_teacher_earnings;
create policy institute_teacher_earnings_read_own
  on public.institute_teacher_earnings
  for select to authenticated
  using (
    exists (
      select 1
        from public.institute_teacher_accounts a
       where a.teacher_id = institute_teacher_earnings.teacher_id
         and a.user_id = (select auth.uid())
         and a.is_active
    )
  );

drop policy if exists institute_teacher_payouts_read_own
  on public.institute_teacher_payouts;
create policy institute_teacher_payouts_read_own
  on public.institute_teacher_payouts
  for select to authenticated
  using (
    exists (
      select 1
        from public.institute_teacher_accounts a
       where a.teacher_id = institute_teacher_payouts.teacher_id
         and a.user_id = (select auth.uid())
         and a.is_active
    )
  );

drop policy if exists institute_teacher_payout_allocations_read_own
  on public.institute_teacher_payout_allocations;
create policy institute_teacher_payout_allocations_read_own
  on public.institute_teacher_payout_allocations
  for select to authenticated
  using (
    exists (
      select 1
        from public.institute_teacher_payouts p
        join public.institute_teacher_accounts a
          on a.teacher_id = p.teacher_id
       where p.id = institute_teacher_payout_allocations.payout_id
         and a.user_id = (select auth.uid())
         and a.is_active
    )
  );

-- The view already uses security_invoker=true; its underlying SELECTs remain
-- constrained by the policies above. Never grant access to manager dashboard views.
commit;

-- REQUIRED TESTS:
-- 1. Manager can read all rows.
-- 2. Teacher A sees only their own earnings, payouts and payout allocations.
-- 3. Teacher B cannot see Teacher A's rows.
-- 4. Disabled/unlinked teacher account sees no rows.
-- 5. Teacher cannot INSERT/UPDATE/DELETE financial records.
-- 6. Teacher cannot read institute_finance_dashboard_v or institute_finance_monthly_v.
-- 7. Verify institute_teacher_balance_v returns only the caller's teacher row.
-- 8. No production SQL has been executed by this review file.

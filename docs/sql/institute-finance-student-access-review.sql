-- REVIEW ONLY — DO NOT RUN ON PRODUCTION
-- Student-scoped financial reads. No writes are granted to students.
-- Student identity is institute_memberships.user_id = auth.uid().
-- Guardian access is deliberately excluded until verified guardian links exist.

begin;

grant select on public.institute_memberships,
                public.institute_student_monthly_fees,
                public.institute_student_monthly_fee_items,
                public.institute_receipts,
                public.institute_receipt_allocations,
                public.institute_student_credit_ledger
to authenticated;

drop policy if exists institute_memberships_student_read_own on public.institute_memberships;
create policy institute_memberships_student_read_own
  on public.institute_memberships for select to authenticated
  using (user_id = (select auth.uid()) and membership_type = 'student');

drop policy if exists institute_monthly_fees_student_read_own on public.institute_student_monthly_fees;
create policy institute_monthly_fees_student_read_own
  on public.institute_student_monthly_fees for select to authenticated
  using (
    exists (
      select 1 from public.institute_memberships m
       where m.id = institute_student_monthly_fees.membership_id
         and m.user_id = (select auth.uid())
         and m.membership_type = 'student'
    )
  );

drop policy if exists institute_fee_items_student_read_own on public.institute_student_monthly_fee_items;
create policy institute_fee_items_student_read_own
  on public.institute_student_monthly_fee_items for select to authenticated
  using (
    exists (
      select 1
        from public.institute_student_monthly_fees mf
        join public.institute_memberships m on m.id = mf.membership_id
       where mf.id = institute_student_monthly_fee_items.monthly_fee_id
         and m.user_id = (select auth.uid())
         and m.membership_type = 'student'
    )
  );

drop policy if exists institute_receipts_student_read_own on public.institute_receipts;
create policy institute_receipts_student_read_own
  on public.institute_receipts for select to authenticated
  using (
    exists (
      select 1 from public.institute_memberships m
       where m.id = institute_receipts.membership_id
         and m.user_id = (select auth.uid())
         and m.membership_type = 'student'
    )
  );

drop policy if exists institute_allocations_student_read_own on public.institute_receipt_allocations;
create policy institute_allocations_student_read_own
  on public.institute_receipt_allocations for select to authenticated
  using (
    exists (
      select 1
        from public.institute_receipts r
        join public.institute_memberships m on m.id = r.membership_id
       where r.id = institute_receipt_allocations.receipt_id
         and m.user_id = (select auth.uid())
         and m.membership_type = 'student'
    )
  );

drop policy if exists institute_credit_student_read_own on public.institute_student_credit_ledger;
create policy institute_credit_student_read_own
  on public.institute_student_credit_ledger for select to authenticated
  using (
    exists (
      select 1 from public.institute_memberships m
       where m.id = institute_student_credit_ledger.membership_id
         and m.user_id = (select auth.uid())
         and m.membership_type = 'student'
    )
  );

commit;

-- REQUIRED TESTS:
-- 1. Student A reads only own membership, fees, fee items, receipts, allocations and credit.
-- 2. Student A cannot read Student B rows by changing membership/receipt IDs.
-- 3. Non-member authenticated user and anon read no student finance rows.
-- 4. Student cannot insert/update/delete any financial table or invoke manager RPCs.
-- 5. Manager retains full access under existing manager policies.
-- 6. Guardian cannot read until a verified guardian-child link is implemented.
-- 7. Student balance view returns only rows allowed by underlying RLS.
-- 8. No production SQL has been executed by this review file.

-- REVIEW ONLY — DO NOT RUN ON PRODUCTION.
-- Retire the legacy immediate-post teacher payout RPC from client execution.
-- Apply only after institute_teacher_payout_acknowledgement-v2-review.sql is
-- included in the same approved migration and the manager UI uses the
-- draft -> paper signature -> signed confirmation workflow.
--
-- The old RPC remains defined for historical source compatibility, but it
-- must not be callable by browser clients: it posts the payout before a
-- signed paper acknowledgement exists and would bypass the new workflow.

begin;

revoke all on function public.institute_pay_teacher(uuid,integer,text,text,text,boolean)
  from public, anon, authenticated;

-- Explicitly retain authenticated execution only on the signed-voucher path.
grant execute on function public.institute_prepare_teacher_payout_v2(uuid,integer,text,text,text,boolean)
  to authenticated;
grant execute on function public.institute_cancel_teacher_payout_voucher_v2(uuid,text)
  to authenticated;
grant execute on function public.institute_confirm_teacher_payout_v2(uuid,timestamptz,boolean)
  to authenticated;
grant execute on function public.institute_list_manager_teacher_payout_vouchers_v2(text,integer)
  to authenticated;

commit;

-- REVIEW GATES:
-- 1. Confirm no other supported client depends on institute_pay_teacher.
-- 2. Confirm the signed voucher functions are included in the same final
--    dependency-ordered migration before revoking the legacy function.
-- 3. Inspect effective function ACLs after migration; do not rely only on
--    source-level REVOKE statements.
-- 4. Verify a manager can prepare/cancel/list/confirm vouchers, while direct
--    calls to institute_pay_teacher are denied to authenticated and anon.
-- 5. This file is a review artifact only. It has not been executed.

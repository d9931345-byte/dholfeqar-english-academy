# Institute finance role security and legacy RPC hardening review — 2027

Status: static source review only. This is not a security certification, executable migration, or authorization to apply SQL. No production database or financial records were changed.

## 1. Role boundary

| Role | Allowed finance visibility | Forbidden visibility/actions |
|---|---|---|
| Manager | All Institute finance records, receipts, fee allocations, credit, Institute share, expenses, signed teacher payouts, employee payroll, treasury and reconciliation evidence | Cannot silently rewrite/delete posted history; all adjustments need typed reason, evidence where required, audit and idempotency |
| Teacher | Own subject allocations/60% earnings, own confirmed signed payouts, own adjustments/recovery status | No other teacher records; no Institute 40% share, cashbox/bank balance, expenses, payroll, other students' receipts or guardian details |
| Student | Own issued subject fees, own receipts, own credit, own refunds and payment status | No other students, teacher-wide totals, Institute share, expenses, payroll, treasury or internal evidence |
| Verified guardian | Same limited child-specific fee/receipt/credit/refund projection for currently verified linked children | No unlinked/revoked child, other students, teacher earnings, Institute share, expenses, payroll, cash/card balances or manager evidence |
| Anonymous/unrelated authenticated | No Institute finance data or finance writes | All finance tables, views, RPCs and private evidence denied |

A UI hide/show condition is not authorization. Every read projection and writer must enforce role and ownership server-side on every call.

## 2. What the reviewed receipt SQL actually enforces

The file `supabase/review/institute_actual_subject_receipts_v1_review.sql` is review-only and has not been executed.

Observed:
- RLS is enabled for fee items, actual receipts, receipt allocations, student credit applications and student credit ledger.
- Direct SELECT policies on those five tables are manager-only.
- Table privileges are revoked from anon/authenticated and SELECT is granted back to authenticated, with RLS intended to restrict rows.
- Fee issuance, actual receipt posting, credit application and fee-item list RPCs each explicitly check authenticated manager status.
- The three writer/list functions are SECURITY DEFINER with empty search_path; public EXECUTE is revoked and authenticated EXECUTE granted.

This establishes only the visible policy text in this review file. It does not prove production deployment, function owner safety, all dependency ACLs, storage protection, or security of other legacy RPCs.

## 3. Static blockers found in the reviewed SQL

1. **No teacher/student/guardian direct table policies:** the reviewed tables expose manager-only SELECT. Role-specific views/RPCs must be separately implemented and verified before those roles can access their own finance summaries. Do not loosen table policies broadly to solve UI access.
2. **Mastercard state is insufficient:** receipt table has only `mastercard_verified` and `external_reference`; there is no pending/settled status history, statement batch, settlement line or reconciliation proof.
3. **No treasury ledger:** no cashbox/bank account, actual cash movement, refund movement, card settlement or cash count tables/RPCs are in this SQL.
4. **Shared lock mismatch:** receipt posting uses advisory key `geel_future_institute_receipt_post`; credit application uses `geel_future_institute_credit_apply`. They do not share one common membership/credit/fee lock contract. The eventual consolidated writers must use a documented common lock order.
5. **Credit event constraint is too generic:** `credit_reversal` allows a receipt or application reference without typed mutually exclusive source semantics and has no source-specific amount cap in the table constraint. Keep it blocked until replaced by typed correction lines and serialized RPC enforcement.
6. **Allocation ownership gap:** the SQL checks that a fee item belongs to the membership, but it does not visibly enforce that the receipt and fee item belong to the same membership at table level. Writer checks plus explicit composite constraints/trigger or normalized key are required; review the credit-application path as well.
7. **Duplicate fee-item allocation input:** receipt and credit RPCs process JSON array lines one by one; duplicate fee_item_id lines are not explicitly rejected or consolidated before validation. The consolidated writer must reject duplicates or normalize deterministically.
8. **Card verification is caller-supplied:** the current RPC accepts a boolean and reference from the client. A client must not be able to assert settlement by setting the boolean. Verification must be a manager-only server-side state transition backed by evidence and then separately settled.
9. **RLS/ACL scope is incomplete:** this file does not inspect every dependency table, sequence, function owner, default privilege, private storage bucket or all legacy RPC overloads. A complete privilege matrix and catalog preflight are mandatory.
10. **SQL text integrity issue:** the final grant/revoke section contains literal backslash-n sequences adjacent to statements in the fetched source. Validate the raw file bytes and SQL parser behavior before any consolidation; do not assume this file compiles.
11. **No production evidence:** static review does not establish that any of these objects exist or are active in Supabase.

## 4. Legacy UI/RPC cutover safeguards

The current manager UI inventory lists legacy calls including:
- `institute_post_student_receipt`
- `institute_pay_teacher`
- `institute_post_expense`
- `institute_payroll_employee`
- `institute_generate_monthly_fee`
- dashboard/monthly/options/list RPCs.

The names and UI callers do not prove the live functions exist or implement the new controls. Before release:
- inspect exact live/catalog definitions and overloads read-only;
- inspect all direct browser table writes and reads;
- verify EXECUTE grants and function owner/search_path for each function;
- make every finance writer manager-only and atomic;
- retire or deny legacy writers at the same cutover as the canonical writers, after caller migration;
- ensure legacy RPCs cannot bypass signed teacher vouchers, Institute-share balance, cash/card balance, payroll payable or idempotency;
- keep the UI from reporting success before the canonical transaction returns success.

Do not drop or revoke live functions until dependencies and replacement callers are confirmed in the approved migration plan.

## 5. Required isolated security matrix

Run only after a disposable isolated environment exists, using synthetic identities and synthetic data. Never create fixtures in production.

| Test | Actor | Action | Expected |
|---|---|---|---|
| SEC01 | anon | Read any finance table/view or call writer | Denied |
| SEC02 | unrelated authenticated | Read finance tables and manager RPCs | Denied |
| SEC03 | student A | Read student B receipt/fee/credit by guessed UUID | No rows/denied |
| SEC04 | student A | Call manager receipt/expense/payout/payroll writer | Denied |
| SEC05 | teacher A | Read teacher B earnings/payouts | No rows/denied |
| SEC06 | teacher A | Read own 60% projection | Own rows only |
| SEC07 | teacher A | Read Institute share/cashbox/payroll/expense ledger | Denied |
| SEC08 | verified guardian A | Read currently linked child | Child-specific approved projection only |
| SEC09 | guardian A | Read unlinked or revoked child | No rows/denied |
| SEC10 | guardian A | Read teacher or Institute-wide finance totals | Denied |
| SEC11 | manager | Read manager finance projections | Complete authorized rows |
| SEC12 | manager | Post receipt/expense/payout/payroll with invalid source ID | Rejected atomically |
| SEC13 | manager | Reuse idempotency key with changed payload | Rejected |
| SEC14 | manager | Invoke legacy writer after cutover | Denied or safely routed to canonical writer |
| SEC15 | any authenticated non-manager | Guess private evidence path | Denied |
| SEC16 | teacher/student/guardian | Submit forged role, membership or manager ID | Ignored/rejected; actor and scope derived server-side |
| SEC17 | two concurrent writers | Race on same source/account balance | Serialized; no duplicate or overspend |
| SEC18 | manager | Read correction/audit history | Original and compensating events visible; immutable history retained |

## 6. Release gates

- [ ] Read-only production catalog preflight identifies actual objects, owners, grants, policies, triggers and overloads.
- [ ] Review SQL compiles in isolated disposable Supabase; static text anomalies resolved.
- [ ] Composite source ownership and duplicate allocation-line protections implemented.
- [ ] Credit correction semantics are typed and source-capped.
- [ ] All financial writers share documented lock ordering and idempotency contracts.
- [ ] Mastercard verification and settlement are separate manager/evidence-backed transitions.
- [ ] Treasury, cash count and reconciliation read models are implemented and role-scoped.
- [ ] Manager, teacher, student, guardian, anon and unrelated-user policy tests pass.
- [ ] Private evidence storage access is tested.
- [ ] Legacy writer bypasses are closed only after UI cutover is verified.
- [ ] All test data is deleted after each agreed test section.
- [ ] Manager reviews and explicitly approves exact consolidated SQL before production execution.

## 7. Current decision

Security status is **not yet verified**. The reviewed receipt SQL has a useful manager-only base, but it is incomplete for role-scoped access, card settlement, treasury, and full legacy-RPC hardening. Continue with static review and branch-only documentation. No production SQL, merge or deployment.

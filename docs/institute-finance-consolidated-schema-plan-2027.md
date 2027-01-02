# Institute consolidated finance schema and integration plan — 2027

Status: branch-only architecture and review plan. This is not an executable migration and does not authorize production SQL.

## Goal

Create one coherent finance domain for actual student receipts, subject/teacher fee items, unapplied student credit, teacher earnings, Institute share, expenses, and signed teacher payouts. Do not deploy the current review SQL as a standalone migration or wire the existing UI to it until the consolidated schema and RPC contracts are approved.

## Canonical source-of-truth model

### 1. Student charges
- `institute_fee_items`: one row per approved membership + subject + teacher snapshot + academic period.
- Unique key prevents duplicate fee issuance for the same student/subject/teacher/period.
- The row snapshots subject, teacher, academic year, fee amount, issue timestamp and manager.
- Historical teacher assignment changes never rewrite previously issued fee items.

### 2. Actual student receipts
- `institute_actual_receipts`: one immutable row for each actual cash or verified Mastercard receipt.
- Unique idempotency key scoped to student membership; retry with identical payload returns the original receipt, changed payload is rejected.
- Cash and Mastercard validation is server-side. A card reference alone is not proof of payment; manager verification is required.
- Receipt posting and allocation are one atomic transaction.

### 3. Allocation and student credit
- `institute_receipt_allocations`: immutable allocation from a receipt to one fee item.
- Every allocation must belong to the same student membership as the receipt.
- Allocation cannot exceed either the receipt's unallocated amount or the fee item's remaining balance.
- **Required addition before production:** a dedicated append-only student credit ledger (or an equivalent immutable credit transaction model). A receipt amount not initially allocated creates a credit liability for that student. Later allocation of credit to a fee item must consume that credit in a separate atomic operation and create the corresponding subject allocation. It must not create a second cash receipt or double-count cash.
- Student credit balance = credit additions from actual receipts minus credit applications and approved credit reversals. Credit is not income and creates no teacher/Institute share until allocated to a subject fee item.
- The present review SQL returns `unapplied_credit_iqd` as a calculation only; it does not persist credit for later use. This is a known release blocker.

### 4. Share ledger
- Canonical immutable share events or a rigorously constrained allocation-derived projection records the split for every subject allocation.
- Teacher share is 60% and Institute share is the remainder, with one deterministic whole-IQD rounding rule applied once per allocation.
- Teacher earnings are attributed to the teacher snapshot on the fee item, never the student's current teacher assignment.
- Institute share is the only pool that can fund Institute operating expenses.
- Student credit, unpaid fees, and teacher 60% are excluded from expenseable Institute funds.

### 5. Institute expenses
- Expense categories are manager-configurable and historical labels are snapshotted.
- Expense records have draft/posted/reversed lifecycle, voucher number, date, amount, payment method, payee, description, evidence reference, manager and audit timestamps.
- Only posted expenses reduce available Institute share.
- Posting must lock and recompute the available Institute balance in the same transaction; reject overspend in the first release.
- Posted expenses are corrected through append-only reversal events, not deletion or silent edits.

### 6. Teacher payouts
- Teacher earnings and teacher payouts are separate.
- Payout voucher states: prepared, printed, signed/awaiting manager confirmation, confirmed, voided.
- Only a manager-confirmed actual handover with amount, date and signed paper voucher evidence reduces unpaid teacher earnings.
- Confirmed payouts are immutable; corrections require audited reversal entries.
- Payout posting locks and recomputes the teacher's payable balance to prevent concurrent overpayment.

## Required dependency order for one consolidated migration set

1. **Preflight / existing schema reconciliation**
   - Verify exact definitions, columns, constraints, triggers, RLS, grants, and owners for memberships, applications, subjects, teachers, teacher accounts, and student subject assignments.
   - Confirm foreign-key targets and existing enum/status values.
   - Do not create duplicate canonical membership or teacher tables.
2. **Fee items and actual receipts**
   - Create fee items, receipts, allocations, indexes, constraints and manager-only RLS.
   - Add idempotent receipt posting and fee-item listing RPCs.
3. **Credit ledger**
   - Add credit transaction/application tables and atomic RPCs to persist and later apply unapplied receipt amounts.
4. **Share and correction ledger**
   - Add allocation/share integrity checks and append-only reversal/correction events.
5. **Institute expenses**
   - Add categories, expenses, reversals, audit events and balance-safe manager RPCs.
6. **Teacher payouts**
   - Add voucher, payout, status event, evidence reference and reversal structures; add manager confirmation RPCs and teacher-only read projection.
7. **Read models and reporting**
   - Add manager finance dashboard, student account, subject/teacher register, teacher settlement, parent-safe student summary, monthly report and cash/card reconciliation.
8. **ACL and final review**
   - Review all SECURITY DEFINER owners, fixed search_path, EXECUTE grants, RLS policies, storage policies, and cross-tenant authorization.
   - Ensure production finance views never read simulation/test tables or `is_test=true` data.

## UI/API contract reconciliation

The current manager UI still calls legacy receipt, fee, expense, payout and dashboard RPC names. The review-only subject receipt API is not a drop-in replacement. Before any UI wiring:
- Inventory every finance RPC call in `institute.js` and record its exact parameters and expected result shape.
- Decide the replacement API names and signatures once, then update all UI callers together.
- Preserve the existing receipt idempotency key across network retries; rotate it only when the user starts a genuinely new receipt attempt. Never generate a new key just because a request timed out.
- Do not keep a localStorage key indefinitely after a confirmed receipt; clear/rotate only after the server returns the receipt ID/number and the UI confirms the completed operation.
- Make the UI display server-returned receipt number, allocated amount and persisted student credit, not client estimates.
- Do not expose a success message before the database transaction reports success.
- Do not silently fall back to legacy student-level FIFO posting when subject allocation is unavailable.

## Critical static review findings

- The review receipt SQL has idempotency key and request fingerprint checks; the manager grant signature must exactly match the nine-argument function signature. This was corrected in the branch.
- The current review SQL's unapplied credit is not persisted and cannot yet be applied to later fee items. It must not be described as a complete credit workflow.
- The review SQL has no append-only reversal model, no Institute expense tables/RPCs, no teacher payout tables/RPCs, no consolidated reporting read models, and no complete storage/ACL review.
- The existing manager UI remains on legacy RPCs and is not connected to the new subject-level model.
- The review SQL must be merged into a single ordered migration only after dependency and schema preflight. Do not execute it directly as-is.
- The existing fixed-sections migration is a separate academic assignment migration; do not edit or re-run it as a substitute for the finance migration.

## Release gates

- [ ] Existing schema and exact foreign-key dependencies inspected.
- [ ] Credit ledger and later credit application implemented.
- [ ] Append-only reversals for receipts, allocations, expenses and payouts implemented.
- [ ] Expense and payout transactional balance locks implemented.
- [ ] All UI/RPC contracts reconciled and no legacy fallback remains.
- [ ] RLS, SECURITY DEFINER, grants and private evidence storage reviewed.
- [ ] Isolated acceptance matrix passes, then all test data is removed.
- [ ] Manager approves the exact consolidated SQL before production application.
- [ ] No merge or deployment without explicit approval.

## Safety boundary

No production SQL, finance data, test records, merge or deployment is performed by this plan. All future test fixtures must run in an isolated disposable environment and be removed after the agreed test phase. Manager identity and base Institute settings must be preserved.
## Student credit review SQL progress — 2027-01-02

- Added review-only `institute_student_credit_applications` and `institute_student_credit_ledger` structures.
- Actual receipt posting now writes a positive credit-ledger entry for the unallocated remainder within the same transaction.
- Added manager-only `institute_apply_student_credit_v1` to apply persisted credit to issued subject fee items, with an idempotency key and payload fingerprint.
- Credit application consumes source receipt credit in received-date order and creates subject allocations linked back to the original receipt, so the original cash receipt is not duplicated.
- Added isolated acceptance cases F19–F23 for persisted credit, FIFO application, retries, changed-payload rejection and insufficient-credit rejection.
- This remains a static review draft. It has not been executed; SQL compilation, constraint semantics, concurrency and transaction behavior remain unverified. It is not production-ready.


## Append-only corrections and reversals — 2027-01-02

- Added `docs/institute-finance-corrections-reversals-review-2027.md` as the correction/reversal design contract.
- The model separates receipt refunds, allocation reversals, source-linked student credit corrections, Institute expense reversals, and teacher payout recovery. It rejects a generic untyped credit reversal.
- Every correction must preserve the source record, use a reason and manager identity, be idempotent, and reverse no more than the source's unreversed amount under the same transaction lock as the original writer.
- Receipt refunds against allocated amounts must reverse the exact historical teacher/Institute share values; refunds against unused credit reduce only the student-credit liability.
- Allocation reversals may return funds to source-linked student credit or accompany an actual receipt refund. They must never rewrite historical allocations.
- Teacher payout reversal remains design-only until the actual recovery versus receivable/offset policy is resolved. A record correction alone must not imply cash recovery.
- Added isolated acceptance cases F24–F38. No executable reversal SQL was added in this pass because current expense/payout source schemas and cash/card recovery contracts must be reconciled first.


## Institute 40% share ledger — 2027-01-02

- Added `docs/institute-share-ledger-and-available-balance-review-2027.md` defining source-linked, append-only Institute share events and the signed balance formula.
- The 40% share is earned only from actual subject allocations. Teacher 60%, student credit, unpaid fees and unverified Mastercard transactions are excluded.
- Expense posting, expense reversal, allocation reversal and actual allocation writers must share one transaction lock and recompute the server-side balance atomically.
- The share balance is an accounting entitlement, not cash-on-hand; cash and Mastercard reconciliation remain separate.
- Added a required decision gate for whether employee payroll is funded from Institute share and how it debits the canonical ledger without double counting.
- No executable ledger SQL was added: current source schemas, legacy writer locks, payroll funding and Mastercard refund semantics still need reconciliation.


## Employee payroll funding decision — 2027-01-02

- Added `docs/institute-employee-payroll-funding-ledger-review-2027.md`.
- Employee/administrative salaries are classified as Institute operating expenses funded from the Institute 40% share; teacher 60% earnings remain separate.
- Adopted a no-double-counting lifecycle: payroll period creation is a due proposal; manager approval recognizes one Institute expense and payroll payable; actual payment settles that payable and records cash/card outflow without a second 40% debit.
- Added W01–W14 isolated acceptance requirements for approval, partial/full payment, over-limit prevention, idempotency, recovery and concurrency.
- The existing payroll UI/RPC contracts still require exact schema and function-definition reconciliation before integration. No production SQL or data was changed.


## Cash, Mastercard settlement and reconciliation — 2027-01-03

- Added `docs/institute-cash-mastercard-settlement-reconciliation-review-2027.md` as the treasury target contract.
- Physical cashbox, settled bank/card balance, pending Mastercard, Institute 40% share, teacher 60% payable and student credit are separate balances.
- Added a proposed append-only treasury movement ledger, configured account registry, settlement batches/lines, reconciliation headers/lines and evidence-backed cash count model.
- Student Mastercard references do not establish settlement. Pending/unverified card funds are excluded from available funds; settlement matches existing receipts and must not create a second receipt.
- Teacher payouts require signed voucher and actual handover confirmation; payroll payments settle an already-recognized payroll payable without a second Institute-share debit.
- Added C01–C30 isolated acceptance requirements. No executable SQL was added and no production data or SQL was touched.

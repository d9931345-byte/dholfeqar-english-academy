# Finance follow-up engineering notes — 2027-01-01

## Completed in the private feature branch

1. Added `docs/sql/institute-manager-expense-history-v2-review.sql`: manager-only bounded expense history reader. It returns expense category, description, amount, payment method, date and external reference without allowing mutation.
2. Added `docs/sql/institute-teacher-finance-self-read-v2-review.sql`: teacher self-service finance summary. The function resolves the active authenticated teacher mapping and returns only that teacher's earned, paid and remaining amounts.
3. Updated `institute-teacher.html` to call `institute_get_my_teacher_finance_v2()` instead of querying the broad balance view by a client-supplied teacher id.
4. Reviewed the payroll-period handler and removed the obsolete direct insert path in the private branch. Payroll setup now has one intended manager RPC path.

## Remaining integration items

- The manager expense-history RPC is not yet connected to the manager page. A source update attempt encountered a GitHub contents conflict; no UI change is claimed.
- Receipt and payroll history panels use manager-only read RPCs, but the employee selector and monthly payroll period workflow still need one integrated source pass and a full test pass.
- The manager expense and payroll payment posting paths need a full SQL dependency/ACL review before any production migration is assembled.
- The teacher finance RPC relies on the reviewed teacher-account mapping columns and financial allocation tables; it must be validated against the consolidated schema before activation.

## Financial correction policy

- Never delete or overwrite posted receipts, expense records, teacher payouts, payroll payments, cash-ledger rows or historical allocations.
- Corrections must be append-only and manager-authorized, with a reason, original target reference, actor and timestamp.
- A reversal must create compensating ledger movements and reverse the related accounting allocations in a single transaction. A partial correction must record the exact amount and must not exceed the un-reversed original amount.
- Receipt reversal needs to unwind student fee allocations, teacher 60% earnings, institute 40% share and student credit consistently. It must not silently rewrite the original receipt.
- Expense/payout/payroll reversal must restore the appropriate cash or Mastercard balance and reverse the relevant institute/teacher/employee balance effect. No generic adjustment should be allowed to bypass these invariants.
- Mastercard entries remain manually verified against an external transaction; no payment gateway is assumed.

## Release status

All SQL files listed above are review-only. No production SQL, merge, deployment, or test execution was performed. The project remains on the private feature branch pending complete migration consolidation, explicit review, approval and the later comprehensive test phase.


## 2027-01-01 — teacher payout history and receipt-selector hardening

- Added review-only `docs/sql/institute-teacher-payout-history-self-read-v2-review.sql`.
  The payout history RPC derives the teacher identity from the caller's active
  `institute_teacher_accounts` mapping and active teacher record; callers cannot
  supply another teacher ID. It returns a bounded, newest-first payout history.
- Integrated a payout-history section into `institute-teacher.html`, alongside
  the existing self-scoped earned/paid/remaining summary. The UI calls
  `institute_list_my_teacher_payouts_v2`; this remains dormant until the
  reviewed SQL is separately approved and applied.
- Replaced the manager receipt student selector's direct browser query joining
  `institute_memberships` and `institute_applications` with the existing
  manager-only finance options RPC. This reduces direct exposure of application
  identity fields to the browser query layer.
- Bumped the manager page script cache reference to v23 for the selector change.
- No SQL was executed, no tests were run, and no production deployment or merge
  occurred. These changes remain on the private feature branch.
- Before activation, consolidate and review function signatures, table columns,
  ACLs, function ownership, RLS behavior, and the complete migration order.


## 2027-01-01 — manager expense history UI integration

- Added a manager-only expense-history section to `institute.html` with a refresh control and a bounded list display.
- Connected `institute.js` to `institute_list_manager_expenses_v2(p_limit => 200)`; the UI displays date, category, description, amount, payment method and external reference.
- The expense list refreshes when the expenses panel opens, when the manager requests refresh, and after a successful expense post.
- Bumped the manager script cache reference to v24.
- This is a UI integration against review-only SQL. It is not active until the manager explicitly reviews and approves the consolidated migration and the RPC is deployed.
- No tests, production SQL, merge, or deployment were performed.


## 2027-01-01 — confirmed per-subject teacher share and reversal design

- Confirmed from the current review SQL that the 60% teacher share is calculated per actually received allocation against a monthly fee item, whose teacher_id is snapshotted from the corresponding student-subject assignment.
- The teacher assigned to a subject receives 60% of that subject's allocated payment; the Institute receives the remaining 40%. Other teachers do not receive a share of unpaid subjects or another teacher's fee item.
- Added `docs/institute-financial-reversal-design-review.md` describing the share calculation, source-of-truth chain, and safe append-only reversal requirements.
- The design deliberately does not introduce reversal SQL yet because teacher recovery/offset handling after a payout needs a clear audited workflow.


## 2027-01-01 — teacher signed payout acknowledgement workflow

- Added `docs/institute-teacher-payout-acknowledgement-workflow-review.md` after reviewing the existing manager payout handler and print voucher.
- Identified a sequencing gap: the current browser calls `institute_pay_teacher` first, which posts the payout, and only then prints a paper voucher with a signature line. Therefore the current flow can mark a payout paid before the teacher has signed.
- Specified a safer two-stage design: manager creates a non-financial draft voucher; teacher signs the printed receipt and dates it; manager confirms the signed receipt; only then does one transaction post payout allocations, ledger outflow, and audit.
- Drafts must not affect paid totals or teacher remaining balance. Confirmations must be manager-only, idempotent, concurrency-safe, and tied to a unique voucher number. Reprints retain the same number and are visibly marked.
- This is a design artifact only. Existing payout UI/RPC behavior has not yet been changed; no SQL, tests, merge, or deployment were performed.

## 2027-01-01 — branch-only payout acknowledgement RPC design

- Added `docs/sql/institute-teacher-payout-acknowledgement-v2-review.sql`: voucher table, bounded manager list, prepare, cancel, and signed-confirmation RPCs.
- The prepare step creates a non-financial voucher and audit event only. The confirmation step requires explicit manager attestation that the teacher physically signed, records the actual receipt date, and in one transaction creates the payout, FIFO earning allocations, cash/card ledger outflow, voucher linkage, and audit event.
- Added idempotent handling for a repeated confirmation after a successful post, plus a cancellation path for unsigned vouchers.
- Important unresolved concurrency blocker: the current draft checks cash/card balance but does not yet share an account-level lock with expense/payroll writers. This must be reconciled before activation; the SQL is review-only and not production-safe as-is.
- The manager UI still uses the old post-then-print sequence. It has not been switched to the new RPCs until the shared ledger locking and UI state flow are reconciled. No SQL, tests, merge, or deployment were performed.


## 2027-01-01 — shared finance outflow lock reconciliation

- Inspected the existing review-only finance settlement RPCs. The legacy teacher payout, operating expense, and payroll payment functions all serialize their account-balance checks with the same transaction advisory lock: `pg_advisory_xact_lock(hashtext('geel_future_institute_share_spend'))`.
- Updated the signed teacher payout voucher prepare and confirm RPCs to acquire that exact shared lock immediately before reading the cash/Mastercard ledger balance. This aligns both stages with the existing expense/payroll/payout writers and prevents those concurrent outflows from independently passing a stale balance check.
- The prepare-stage lock is only a momentary validation; a draft does not reserve funds. Confirmation rechecks the balance under the same lock and remains the only operation that posts the payout.
- Consolidation must preserve this exact lock key in every account-balance/outflow/reversal writer. New outflow code that omits it would reopen the race.
- SQL remains review-only; no production SQL, merge, deployment, or tests were performed. The deferred comprehensive test phase must still verify concurrent contention across payout, expense, payroll, and reversal paths.


## 2027-01-01 — manager UI switched to signed payout vouchers

- Replaced the manager's previous post-then-print handler. The form now calls `institute_prepare_teacher_payout_v2()` to create a non-financial draft voucher and prints the unique voucher number, teacher, amount, payment method/reference, acknowledgement declaration, and signature/date fields.
- Added a manager voucher list with reprint, cancel-with-reason, and signed-confirmation actions. Confirmation requires a date and an explicit manager checkbox attesting that the paper receipt is physically signed, then calls `institute_confirm_teacher_payout_v2()`.
- The manager UI refreshes voucher history after prepare/cancel/confirm and refreshes finance totals only after final confirmation. It no longer calls the legacy `institute_pay_teacher()` from the payout form.
- Updated the manager script cache reference to v25.
- This is branch-only UI integration against review-only RPCs. It will not operate until the SQL is consolidated, reviewed and separately approved. No production SQL, merge, deployment, or tests were performed.
- Remaining review: confirm schema compatibility for the payout `paid_at` and cash-ledger `occurred_at` columns, ensure reprint labeling and actual date semantics match the paper workflow, and run the deferred full concurrency/security test suite.


## 2027-01-01 — retire legacy immediate teacher payout RPC

- Static review found that the old `institute_pay_teacher()` RPC remains executable by authenticated clients in the settlement review SQL, even though the manager browser form no longer calls it.
- This is a workflow bypass: a caller could post a teacher payout immediately without creating a draft voucher or confirming a signed paper acknowledgement.
- Added `docs/sql/institute-teacher-payout-retire-legacy-rpc-v2-review.sql` to revoke client execution of the legacy RPC and explicitly retain authenticated execution on the signed-voucher prepare, cancel, confirm and manager-list RPCs.
- This is a review-only SQL hardening artifact. It must be ordered after the legacy settlement and signed-voucher function definitions in the consolidated migration. No SQL was executed and no tests were run.

# Institute finance UI/RPC inventory — 2027-01-02

Status: static source inventory from `institute.js` on `institute-structure-2027`. This records UI call sites only; it does not prove that any RPC or backing table exists in Supabase.

## Manager finance RPC calls found

| UI area | Current RPC | Parameters / usage observed | Review status |
|---|---|---|---|
| Finance dashboard | `institute_get_manager_finance_dashboard_v2` | no arguments; expects one dashboard object | Existing UI contract; live existence not verified |
| Simulation dashboard | `institute_get_finance_test_dashboard_v1` | no arguments | Test-only display; must remain isolated from actual finance |
| Monthly finance report | `institute_list_manager_monthly_finance_v2` | no arguments; expects month, receipts, teacher share, Institute share fields | Existing UI contract; live existence not verified |
| Finance options | `institute_list_manager_finance_options_v2` | no arguments | Existing UI contract; live existence not verified |
| Monthly student fee | `institute_generate_monthly_fee` | membership ID, month date; expects total due, applied credit, remaining due | Legacy student-level workflow; not equivalent to subject fee-item issuance |
| Teacher payout | `institute_pay_teacher` | teacher ID, amount, method, external reference, notes, Mastercard verification | Current UI does not require teacher signature, actual handover date or voucher evidence before posting |
| Institute expense | `institute_post_expense` | category, description, amount, method, external reference, attachment path, Mastercard verification | Current UI expects immediate post; no visible draft/reversal lifecycle |
| Payroll list | `institute_list_manager_payroll_v2` | limit 300 | Employee payroll is distinct from teacher 60% earnings |
| Employee create | `institute_create_employee_v2` | name, job title, default salary | Manager employee setup |
| Payroll period | `institute_create_payroll_period_v2` | employee ID, month, optional amount override | Monthly employee salary due |
| Payroll payment | `institute_payroll_employee` | payroll period ID, amount, method, reference, notes, Mastercard verification | Current UI posts payment directly; signed paper acknowledgement workflow is not represented |
| Receipt list | `institute_list_manager_receipts_v2` | limit 200 | Legacy receipt read model |
| Student receipt | `institute_post_student_receipt` | membership, amount, method, reference, payer, notes, Mastercard verification, idempotency UUID | Current UI persists one pending key in localStorage and reuses it for same fingerprint across reload/retry; new payload gets a new key; clears key only after RPC success |

## Important UI observations

1. The receipt form already passes `p_idempotency_key` to the legacy `institute_post_student_receipt` RPC. The new review-only API is named `institute_post_actual_receipt_v1` and also requires per-subject allocation JSON. It is not a drop-in replacement.
2. The current UI prints a teacher payout voucher with a signature area, but it calls `institute_pay_teacher` before printing. Therefore printing/signing the paper after the RPC does not satisfy the required control that signature and actual handover date are recorded and manager-confirmed before the payout reduces unpaid teacher earnings.
3. The expense UI posts immediately and passes `p_attachment_path: null`; no evidence attachment is currently collected in this form.
4. Employee payroll payment is a separate flow from teacher share payout. Do not combine administrative employee salaries with teacher 60% earned balances.
5. The monthly fee generator currently reports student-level credit application. The new subject-level review SQL does not yet persist reusable credit. The two models must not be mixed.
6. The manager finance dashboard and monthly report may expose aggregates, but their existing names do not establish that they use the new subject allocation, teacher snapshot, Institute-only expense and signed payout ledger rules.

## Integration decisions required before UI changes

- Keep existing UI calls untouched until a consolidated API migration is approved.
- Replace the student-level receipt flow as one coordinated change: fee-item selection, subject/teacher allocation, persistent credit display, new idempotent RPC, returned receipt and allocation details, and manager read model.
- Replace immediate teacher payout posting with prepare → print → obtain paper signature → record actual handover date/evidence → manager confirm. Only confirmation posts the payout.
- Add expense draft/post/reversal and evidence handling; enforce available Institute 40% balance server-side.
- Keep payroll as a separate employee liability and ensure its funding source is explicitly defined in the consolidated ledger.
- Reconcile all dashboard and monthly report result fields against canonical ledgers before showing totals as actual.

## Safety

No UI files were changed in this inventory pass. No RPC was called against production, no SQL was executed, no financial data or test data was created, and no merge/deployment occurred.


## Employee payroll funding reconciliation — 2027-01-02

- The agreed funding boundary is now explicit: employee/admin payroll is charged to Institute 40% share; teacher 60% payouts remain separate.
- Payroll-period creation is treated as a proposed amount due; manager approval must recognize one expense/payable; actual payment settles that payable and must not debit the 40% share again.
- Existing UI calls `institute_create_payroll_period_v2` and `institute_payroll_employee` have not yet been verified against this lifecycle. Exact SQL definitions, grants, table effects and result shapes remain a blocker.
- Do not connect payroll totals to the canonical Institute-share ledger until the double-counting and idempotency checks are satisfied.


## Treasury and card reconciliation gap — 2027-01-03

- Added `docs/institute-cash-mastercard-settlement-reconciliation-review-2027.md`.
- The current receipt review API's `mastercard_verified` boolean and external reference are insufficient to prove settlement; settlement batch/status/evidence/reconciliation are not present in that review SQL.
- The legacy UI inventory has no verified treasury-account, cash-count, settlement-batch, statement-line matching or reconciliation RPC contract.
- Do not show pending Mastercard as cash available, and do not connect treasury totals to existing dashboard RPCs until exact SQL definitions and source effects are inspected.
- Cash/card payout, refund, expense and payroll payment writers must share source/account locks and create one append-only movement atomically. Existing UI calls remain unverified and unchanged.

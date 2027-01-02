# Institute employee payroll funding and ledger integration — 2027

Status: review contract based on the existing manager UI/RPC inventory. This is not a production migration and does not authorize SQL execution.

## Scope and distinction

This policy covers Institute employees and administrative staff paid by the Institute (for example, administrative wages and support staff). It does not cover a teacher's 60% share, which is earned from actual subject allocations and settled through the separate signed teacher-payout voucher workflow.

The agreed funding boundary is:
- employee/admin salaries are Institute operating expenses funded only from the Institute's 40% share;
- teacher 60% earnings remain a separate teacher payable and must never be used to fund employee payroll;
- student credit, unpaid tuition, pending or unverified Mastercard transactions are not available funding.

## Payroll lifecycle and accounting treatment

Keep three concepts distinct:

1. **Payroll period / salary due** — a manager-created calculation of the employee's salary entitlement for a month. This is a payroll liability proposal, not a cash payment and not automatically an expense ledger debit.
2. **Approved payroll expense** — manager approval/finalization of the amount due creates one Institute expense recognition event linked to the payroll period. This consumes Institute 40% share once and creates/updates the employee payroll payable.
3. **Actual payroll payment** — cash or verified Mastercard payment settles the already-recognized payroll payable. It creates a cash/card outflow and reduces payroll payable; it must not debit Institute 40% a second time.

This avoids the two common errors: deducting salary once when a payroll period is created and again when paid, or treating an unpaid salary period as if cash has already left the Institute.

If the existing implementation cannot represent approval/finalization separately from payment, it must be refactored before it is connected to the canonical finance ledger. Do not infer the accounting event from a legacy RPC name.

## Required links and records

Each payroll period should retain:
- employee ID and immutable employee-name snapshot;
- payroll month and salary amount in whole IQD;
- prepared/approved status, manager, timestamps and reason/notes;
- unique link to exactly one Institute expense-recognition event when approved;
- outstanding payable amount derived from approved payroll amount minus confirmed payments and approved payment reversals.

Each payment should retain:
- payroll period ID, employee ID, amount, method, verified external reference where applicable;
- unique idempotency key and request fingerprint;
- actual payment date, manager and server timestamp;
- payment voucher/receipt number and evidence reference where the workflow supports it;
- status and append-only correction/reversal history.

All amounts are positive integer IQD at input. Server-side transactions compute and enforce balances.

## Posting rules

### Approving payroll expense

- Manager-only; derive identity from auth.uid().
- Acquire the same Institute-share lock used by actual allocations, allocation reversals, expense posting and expense reversal.
- Lock the payroll period and recompute available Institute share.
- Reject if the payroll period is already approved/posted or the same period is already linked to a posted expense.
- Reject if the amount exceeds the available Institute share.
- Atomically create one posted expense entry categorized as employee payroll, one negative Institute-share ledger event, the payroll payable recognition and audit event.
- Retry with same idempotency key and same payload returns the original recognition; changed payload is rejected.

### Paying payroll

- Manager-only; lock the payroll payable and cash/card account as appropriate.
- Reject payment above remaining payroll payable.
- Cash payment requires no card reference; Mastercard requires verified reference according to the approved card workflow.
- Atomically create payment, reduce payroll payable and record cash/card outflow.
- Do not create another Institute-share expense debit because the approved payroll expense already consumed the 40% balance.
- Retries are idempotent and cannot create duplicate payments.

### Reversal and correction

- Reversing an approved payroll expense restores Institute share only to the extent that the payroll expense has been validly reversed. It must not silently erase actual payments.
- If a payment is reversed but money was not actually recovered, record the amount as receivable/employee recovery due; do not falsely restore cash.
- An actual recovered amount needs a separate dated cash/card receipt/recovery event linked to the original payment.
- Corrections must be append-only and source-linked. Never delete payroll periods, posted expenses or payment history.

## Reporting

Manager dashboard must separately show:
- approved payroll expense charged to Institute 40%;
- payroll payable outstanding;
- actual payroll paid by cash and Mastercard;
- payroll payment reversals and actual recoveries;
- remaining Institute 40% share after approved payroll and other posted expenses.

Do not add payroll payments to expenses a second time in monthly expense totals. Report the expense recognition and payment settlement as two views of the same liability, not two expenses.

Teacher dashboard must not expose employee payroll. Employee payroll access must be limited to the manager and, if later built, an employee's own approved salary/payment view.

## Required acceptance cases

| Case | Setup/action | Expected result |
|---|---|---|
| W01 | Create a payroll period | Salary due is visible; Institute 40% and cash balances do not change |
| W02 | Approve a 250,000 IQD payroll period with enough Institute share | One 250,000 IQD payroll expense and one Institute-share debit; payroll payable becomes 250,000 |
| W03 | Pay 100,000 IQD of approved payroll | Payroll payable becomes 150,000; cash/card outflow is 100,000; Institute share is not debited again |
| W04 | Pay remaining 150,000 IQD | Payroll payable becomes zero; total Institute-share debit remains 250,000 |
| W05 | Attempt to approve payroll above available Institute share | Rejected atomically; no expense/payable recognition |
| W06 | Retry approval with same idempotency key and payload | One expense recognition only |
| W07 | Reuse approval key with changed amount | Rejected |
| W08 | Attempt payment above remaining payroll payable | Rejected |
| W09 | Retry same payroll payment | One payment only |
| W10 | Reverse payroll payment without actual recovery | Receivable/recovery due is shown; cash is not falsely restored |
| W11 | Record actual recovery | Cash/card recovery is recorded once and linked to original payment |
| W12 | Teacher payout is confirmed | No employee payroll debit; teacher payout remains separate from Institute expenses |
| W13 | Concurrent payroll approval and other Institute expense | Shared Institute-share lock prevents overspending |
| W14 | Payroll month appears in expense and payment reports | Expense counted once; payment shown as settlement, not a second expense |

These are acceptance requirements only, not passed tests.

## Existing UI/RPC compatibility blocker

The current manager UI inventory identifies:
- `institute_create_payroll_period_v2` for payroll-period creation;
- `institute_payroll_employee` for direct payroll payment;
- `institute_list_manager_payroll_v2` for payroll listing.

The current UI's direct payment contract does not by itself prove that payroll expense recognition is linked to the Institute 40% share, nor that a payment is not deducted twice. Before integration, inspect the exact live/review SQL definitions, grants, balance ledger effects and return shapes. Replace or wrap the current flow with explicit payroll approval/expense recognition and payment settlement steps. Do not guess signatures or claim the existing RPCs satisfy this policy.

No production SQL, real payroll records, test data, merge or deployment are performed or authorized by this document.

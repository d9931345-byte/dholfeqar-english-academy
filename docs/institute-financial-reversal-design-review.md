# Financial share allocation and correction design — review only

Date: 2027-01-01  
Branch: `feature/future-generation-institute-private`

## Confirmed teacher-share rule

The agreed rule is **60% to the teacher assigned to the student's subject, and 40% to the Institute**, calculated separately for each actually received fee allocation.

The 60% is not divided among all teachers, and it is not a 60% share of the student's entire monthly bill for every teacher. Each monthly fee item snapshots exactly one `teacher_id` from the corresponding active student-subject assignment. When a receipt is allocated to that fee item, the posting RPC calculates:

- Assigned teacher: `round(allocated_iqd * 0.60)`.
- Institute: the exact remainder, `allocated_iqd - teacher_share`.
- Reconciliation: teacher share + Institute share = the fee allocation, with whole-IQD rounding assigned to the Institute remainder.

Example: a student has three subjects, each priced at 200,000 IQD, taught by three different teachers. If the full 600,000 IQD is received and allocated, each subject's teacher earns 120,000 IQD, and the Institute receives 240,000 IQD in total. If only one subject's 200,000 IQD is received and allocated, only that subject's teacher earns 120,000 IQD; the other teachers earn nothing from the unpaid subjects.

This matches the current review SQL shape: fee items carry `student_subject_id` and `teacher_id`; the receipt-posting RPC creates an earnings row from the allocated fee item and records `teacher_share_percent = 60.00`. It does not mean every teacher receives 60% of every student's total payment.

## Required source-of-truth chain

1. Manager confirms the student's subject and teacher assignment.
2. Monthly fee issuance snapshots the corresponding subject, assigned teacher and applicable fee.
3. A receipt is recorded only after actual payment is received and, for Mastercard, manually verified by the manager.
4. FIFO allocation applies the receipt to the student's oldest outstanding fee items.
5. Each allocation creates exactly one teacher earning row for the teacher snapshot on that fee item.
6. The remaining 40% is recorded as the Institute share.
7. Unallocated overpayment remains student credit and does not create teacher earnings until it is applied to a fee item.

Teacher earnings must never be generated merely because a student registered for a subject, because a fee was issued, or because an amount is sitting as unapplied credit.

## Financial correction requirements before SQL implementation

No posted event may be deleted or silently overwritten. Future correction RPCs must be manager-only, reason-required, append-only and transactional.

### Receipt reversal
- Lock the original receipt and related fee items/allocations.
- Reject duplicate reversal or any reversal amount exceeding the unreversed original amount.
- Reverse the related student allocations, teacher earnings and Institute share consistently.
- Reverse any unapplied student credit associated with the receipt.
- Write compensating cash-ledger movement and a linked audit event.
- Preserve original receipt number and original records; issue a separate reversal reference.

### Expense reversal
- Lock the original expense and ledger event.
- Check unreversed amount and available accounting state.
- Write a compensating ledger movement and append-only adjustment/audit entry.
- Restore the Institute share accounting only; never change teacher earnings.

### Payout/payroll reversal
- Lock the original payment and allocations.
- Do not allow reversal to create negative teacher/employee balances or duplicate availability.
- Reverse cash or Mastercard clearing movement and append audit event.

## Outstanding design decisions / implementation gates

- Partial versus full reversal UI: SQL design should support exact partial amounts, while UI may initially expose full reversal only to reduce mistakes.
- Define how a reversal reference is printed and linked to the original voucher.
- Define how previously paid teacher earnings are represented if the original student receipt is later reversed; no teacher balance may be silently debited without an auditable recovery/offset workflow.
- Reconcile monthly report timezone and reporting boundaries.
- Build isolated transaction tests for concurrent reversal attempts, duplicate retries, partial reversal, rollback, and reconciliation across teacher share, Institute share, student credit and cash/card ledgers.

## Status

This document is a design specification only. It adds no SQL, does not execute a database change, and does not activate financial corrections. The exact migration remains subject to review and explicit approval before any production execution.

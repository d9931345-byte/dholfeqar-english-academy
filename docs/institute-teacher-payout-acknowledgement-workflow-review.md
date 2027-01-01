# Teacher payout acknowledgement workflow — review design

Status: design only; no production SQL or live behavior is changed by this document.

## Required business rule

Every amount handed or transferred to a teacher must have a printed teacher payout receipt. The teacher signs the paper receipt and writes/accepts the actual receipt date. The Institute retains the signed original or a scanned copy in its financial records.

A payout must not be represented as paid, allocated against teacher earnings, or reduce the teacher's outstanding balance until the manager confirms that the teacher has signed and acknowledged receipt. Printing a blank receipt or preparing a draft is not proof of payment.

## Correct two-stage workflow

1. **Prepare a payout voucher (draft).**
   - Manager selects one teacher and enters the intended amount, payment method, and any Mastercard transaction reference.
   - Server validates the teacher identity, amount, and available unpaid earnings, but does not create a payout, payout allocation, or cash-ledger movement.
   - Server creates a unique, human-readable voucher number and an immutable draft snapshot (teacher, amount, method, reference, creator, creation time).
   - Draft status is `awaiting_teacher_signature`. Draft is not included in paid totals.

2. **Print and obtain acknowledgement.**
   - Print a receipt showing Institute name, unique voucher number, teacher name, amount in IQD, payment method, transaction reference when applicable, and the actual date/time of handover.
   - Include a clear declaration: “أقرّ أنا المدرس المذكور أعلاه باستلام المبلغ كاملاً” and blank fields for teacher signature, actual receipt date, and manager signature/stamp.
   - Manager hands over/transfers the amount and obtains the teacher's handwritten signature and date on the paper.
   - Retain the signed paper in Institute records. A scanned attachment can be considered later, but must not be mandatory until a secure storage and access policy is defined.

3. **Confirm signed receipt and post the payout.**
   - Manager confirms only after seeing the signed paper, entering the actual receipt date and optionally a paper-file reference.
   - Server verifies manager authorization, draft ownership/status, teacher active status, unpaid earnings, and cash/card balance at confirmation time; locks relevant rows to prevent concurrent overpayment.
   - In one transaction, create the payout and earning allocations, cash-ledger outflow, audit event, and link to the voucher. Mark the voucher `paid_acknowledged`.
   - The payout's `paid_at` must represent the actual acknowledgement/handover time supplied by the manager, with a server audit timestamp kept separately.

## State and integrity rules

- Allowed lifecycle: `awaiting_teacher_signature` → `paid_acknowledged`; or `awaiting_teacher_signature` → `cancelled` / `expired`.
- No direct transition from draft to paid without manager confirmation.
- A draft may not be edited after printing. If details are wrong, cancel it and prepare a new voucher; preserve the cancelled record and audit reason.
- Confirmation must be idempotent. Repeated confirmation returns the same posted payout and must never double-allocate earnings or create a second ledger movement.
- Enforce one payout per confirmed voucher and one voucher per payout.
- Do not permit confirmation above the teacher's unpaid earnings or available cash/card balance.
- Do not let a teacher confirm their own payment or alter the voucher; teacher portal remains read-only for payout history.
- A missing signature means no payout confirmation. If the payment has already been sent electronically but the teacher has not signed, keep the voucher awaiting acknowledgement and do not mislabel it as signed/acknowledged.
- A later dispute, correction, or reversal must use the append-only financial adjustment workflow; never delete the original payout or voucher.

## Printed receipt minimum fields

- Institute name and title: وصل استلام مستحقات مدرس.
- Unique voucher/receipt number.
- Teacher's full name.
- Amount in digits and words (IQD).
- Payment method: cash or Mastercard; external transaction reference when applicable.
- Actual receipt date and time.
- Teacher declaration of receipt.
- Teacher signature and manager signature/stamp.
- Optional notes / paper archive reference.

## Security and audit requirements

- Draft creation, printing/reprint, cancellation, and final confirmation must be manager-only and audited.
- Reprints must show the same voucher number and a visible “نسخة إعادة طباعة” label; never create a second voucher.
- Teacher payout history and finance totals must include only confirmed payouts.
- Avoid storing a digital signature image or sensitive identity material by default. If scanned receipts are later supported, use private storage, strict manager-only access, and an audit trail.
- Validate exact payout table and teacher-account mapping columns against the consolidated schema before writing migration SQL.

## Required tests (deferred to the agreed comprehensive test phase)

- Draft does not change paid totals, teacher remaining balance, or cash/card ledger.
- Unsigned draft cannot be confirmed by any non-manager.
- Manager confirmation with signed receipt posts one payout, allocations, and one ledger movement atomically.
- Duplicate confirmation is idempotent.
- Concurrent confirmations cannot overpay the teacher or overdraw the relevant payment account.
- Cancelled/expired drafts cannot be confirmed.
- Reprint retains voucher identity and is visibly marked.
- Teacher A cannot read Teacher B's payout or draft; teacher cannot mutate payout state.
- Teacher payout history and manager dashboard reconcile exactly to confirmed payouts.

## Implementation boundary

This document is a review specification only. It does not alter the existing payout RPC or printed voucher behavior. The current branch code still posts the payout before printing; that behavior must be replaced in a future branch-only implementation after the required schema and RPC design are reconciled. No production SQL, merge, deployment, or tests are authorized by this design.

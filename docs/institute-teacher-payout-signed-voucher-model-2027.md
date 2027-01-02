# Institute teacher payout and signed paper voucher model — 2027

Status: branch-only implementation contract. This document does not create production tables, execute SQL, insert amounts, apply migrations, merge, or deploy.

## Purpose

Record payment of a teacher's earned 60% share separately from student receipts. A teacher earning is not a payout. The teacher is not considered paid until the actual amount and date are recorded, the teacher's handwritten signature is evidenced on a paper receipt, and the Institute manager confirms the signed voucher.

## Source of payable balance

- Earnings originate only from actual receipt allocations to fee items whose immutable teacher snapshot identifies the teacher.
- Teacher earned amount is the sum of the 60% shares recorded on those allocations, net of approved append-only earning reversals.
- Confirmed payouts reduce the unpaid balance. Prepared, printed, or awaiting-signature vouchers do not reduce it.
- Payable balance = net earned share minus confirmed payout amounts. It must never be negative.
- Institute expenses are not deducted from teacher earnings; expenses are charged only against the Institute's 40% share.
- A later student reassignment does not move historical earnings from the original teacher.

## Voucher lifecycle

1. **Prepared** — manager selects one teacher, enters a proposed amount and optional notes. The system calculates the current unpaid balance server-side. No cash-out or balance reduction occurs.
2. **Printed** — a uniquely numbered paper voucher is produced with teacher name, amount in IQD, preparation date, voucher number, and a clear signature/receipt area. Printing alone does not mean payment.
3. **Signed / awaiting manager confirmation** — after the teacher physically receives the money, the manager records the actual handover date and confirms that the teacher signed the paper receipt. A scanned/photo copy or a durable private storage reference to the signed voucher is attached where available. A signature checkbox alone must not be presented as a scanned signature.
4. **Confirmed** — manager confirms the evidence and actual receipt date. Only then is the payout posted to the immutable payout ledger and deducted from the teacher's unpaid balance.
5. **Voided** — a prepared or printed voucher that was not paid may be voided with a reason. It creates no cash-out and does not affect earned or unpaid balances. A confirmed payout cannot be deleted or silently voided; it requires a separately authorized reversal event with reason and audit trail.

## Required payout record

- immutable payout ID and human-readable voucher number;
- teacher ID and teacher name snapshot;
- amount in whole IQD, strictly positive;
- currency fixed to IQD;
- payment channel / cash reference if later supported; do not assume a Mastercard payout workflow exists;
- prepared by and prepared timestamp;
- status and status-change audit events;
- actual handover date and time;
- manager who confirmed the handover;
- signed paper voucher evidence reference, private file object key or scan attachment when stored;
- confirmation timestamp and reason/notes;
- idempotency key for retry-safe confirmation;
- optional earning-period coverage labels, while the actual balance is always computed from ledger entries rather than trusted client totals.

## Transaction and authorization invariants

- Only the authenticated Institute manager can prepare, print, submit evidence, confirm, void, or reverse a payout. Derive manager identity from `auth.uid()`; never trust a client-supplied manager ID.
- The teacher cannot confirm their own payout from the dashboard. Their handwritten paper signature is the receipt evidence; manager confirmation is the authorization event.
- One payout belongs to exactly one teacher. Do not combine several teachers into one voucher.
- At confirmation time, lock the teacher settlement/payout balance and recompute earned, reversed, previously paid and currently payable amounts inside the same database transaction.
- Reject a payout larger than the current unpaid earned balance. Reject zero, negative, fractional-IQD, or non-IQD amounts.
- A voucher cannot become confirmed without a valid actual handover date and explicit manager attestation that the paper receipt is signed. Evidence reference should be required when the file-storage workflow is implemented; until then, the manager must retain the original paper voucher.
- A repeated confirmation request with the same idempotency key and same payload returns the original confirmation. Reusing that key with different details is rejected.
- Concurrent confirmations must not overpay the teacher. Locking and unique idempotency constraints are required.
- Confirmed payout ledger rows and audit events are append-only. Corrections use reversal plus replacement, never destructive update/delete.
- Teachers may read only their own confirmed settlement summary and own voucher history. Manager-wide payout data remains manager-only. Students and guardians must not read teacher payout records.
- Signed voucher scans, if stored, belong in a private bucket with manager-only access and short-lived authorized access URLs. Never expose public object URLs.

## Manager and teacher views

**Manager payout register**
- teacher, subject, earned, paid, unpaid;
- voucher number, proposed amount, status, actual handover date;
- print/reprint action for prepared vouchers;
- evidence status and manager confirmation action;
- void/reversal reason and audit history.

**Teacher settlement view**
- teacher's own earned amount by period;
- confirmed paid amount;
- remaining payable amount;
- voucher number, amount and actual handover date for confirmed payouts;
- no access to other teachers or manager-wide receipts.

## Required isolated acceptance cases

| Case | Action | Expected result |
|---|---|---|
| P01 | Prepare a voucher below unpaid earned balance | Voucher prepared; payable balance unchanged |
| P02 | Print a prepared voucher | Printed status only; no payout posted |
| P03 | Attempt confirmation without actual date | Rejected |
| P04 | Attempt confirmation without manager attestation of signed paper receipt | Rejected |
| P05 | Confirm a valid signed voucher | One payout posted; unpaid balance decreases by exact amount |
| P06 | Confirm more than unpaid balance | Entire transaction rejected |
| P07 | Retry same confirmation with same idempotency key and payload | Original payout returned; no duplicate payout |
| P08 | Reuse key with a different amount or teacher | Rejected |
| P09 | Two concurrent payout confirmations for same teacher | No overpayment; transaction-safe result |
| P10 | Void a prepared/printed unpaid voucher | Voucher voided; earned and payable balances unchanged |
| P11 | Attempt to delete or edit a confirmed payout | Prohibited; correction requires reversal event |
| P12 | Teacher requests another teacher's voucher | No access |
| P13 | Student/guardian requests teacher payout data | No access |
| P14 | Teacher assignment changes after earnings accrue | Historical earnings remain with original teacher |
| P15 | Reversal of confirmed payout | Original remains visible; reversal and reason are audited; payable balance recalculated |

## Implementation blockers and sequencing

- This is a contract only; no payout schema or RPC is claimed to exist yet.
- Before implementation, reconcile actual receipt allocations and earning reversals into a canonical teacher ledger.
- Then define review-only payout/voucher tables, append-only status events, manager RPCs, private evidence storage policy, teacher self-read RPC, and manager/teacher UI contracts.
- Do not wire the current manager finance screen to guessed RPC names.
- Do not generate fake teachers, earnings, payouts, signatures, receipts, or opening balances.
- Run the acceptance cases only in the agreed isolated final test phase, then remove all test data while preserving manager identity and base settings.
- No production SQL is approved by this document.

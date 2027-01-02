# Institute finance corrections and reversals — review design (2027)

Status: design-only release contract. No SQL in this document is approved for execution. Do not mutate or delete posted financial source rows.

## Purpose

Correct mistakes in an actual receipt, subject allocation, student credit, Institute expense, or teacher payout while preserving the original event and a complete audit trail. A correction is a new event linked to the event it corrects; it is never an UPDATE/DELETE of posted financial history.

## Common correction envelope

Every correction command must be manager-only and transactional, with:
- immutable correction ID and human-readable correction number;
- explicit correction type and source entity ID;
- positive correction amount in IQD, bounded by the source's unreversed remainder;
- mandatory reason code and human-readable explanation;
- actor derived from `auth.uid()`, server timestamp, and optional supporting evidence reference;
- UUID idempotency key scoped to the Institute and request fingerprint;
- source event, correction event, resulting ledger movements and audit event committed atomically;
- unique source/correction relationship constraints preventing duplicate or excessive reversal;
- read models showing original, corrected amount, reversed amount, net amount, status and complete event history.

A retry with the same key and same payload returns the original correction. Reusing a key with a different payload is rejected. All correction APIs must use the same relevant transaction/advisory lock as the original writer so that a correction cannot race a new allocation, expense, or payout.

## Correction types and accounting semantics

### 1. Receipt reversal / refund

A receipt reversal represents money actually returned to the payer or an explicitly approved void before settlement. It must identify the original receipt and distinguish:
- **Unallocated receipt remainder:** reduce the original receipt's remaining student-credit liability by the amount reversed. Never create teacher or Institute share.
- **Previously allocated receipt amount:** reverse the exact source allocation(s), and reverse the corresponding teacher 60% and Institute 40% share in the same transaction using the original stored split amounts. Do not recalculate historic shares using a later rule.
- **Mixed reversal:** explicitly list source receipt allocations and any remaining credit portion; the sum must equal the requested refund amount.

The sum of all receipt reversals cannot exceed the original receipt amount. The portion reversed against allocations cannot exceed each allocation's unreversed amount. The portion reversed against credit cannot exceed credit remaining from that source receipt after applications and prior reversals. A receipt cannot be marked fully reversed while any amount remains unaccounted for.

A receipt reversal is not the same as deleting a receipt. The original receipt number remains searchable and is displayed as partially/fully reversed. Cash/card reconciliation records the outflow/refund separately and keeps the original inflow visible.

### 2. Allocation reversal / reassignment correction

An allocation reversal removes an amount from a particular receipt-to-fee-item allocation. It must:
- link to the exact allocation ID;
- reverse no more than its remaining unreversed amount;
- reverse teacher and Institute shares using the exact historical amounts associated with that allocation slice;
- specify the destination treatment: return to student credit sourced to the original receipt, or accompany a separately recorded receipt refund.

Returning an allocation to student credit is a reclassification, not a new receipt and not income. It creates no share until allocated again to a fee item. Reallocation later must retain the original receipt source and create a new append-only allocation event. Never move an old allocation row to another fee item or teacher.

### 3. Student credit correction

Do not use an untyped generic `credit_reversal` row. A credit correction must specify its source:
- reverse unused credit from a named receipt (for refund/void);
- reverse a named credit application (returning it to available student credit when a subject allocation is undone);
- correct a documented ledger-entry error with a manager reason and a link to the erroneous entry.

The system must enforce that the resulting credit balance cannot become negative and that no source receipt's credit is consumed or reversed twice. Credit application reversal must also reverse its linked subject allocation and the corresponding shares atomically; it cannot merely add credit while leaving teacher earnings intact.

### 4. Institute expense reversal

A posted expense can only be reversed by a linked expense reversal event with a reason and evidence. The original expense remains visible. The reversal restores only the Institute-share balance previously reduced by that expense. It must not touch teacher 60% earnings, student credit, or unpaid fees. Partial reversals are allowed only when explicitly supported and cannot exceed the un-reversed expense amount.

### 5. Teacher payout reversal / recovery

A confirmed teacher payout reversal must reference the signed voucher and original payout. Record whether money was actually recovered from the teacher or whether the reversal is an accounting correction still receivable. Do not automatically restore cash merely because a payout record was reversed. A recovery must have its own actual receipt evidence/date/method and must not be counted as student tuition. Teacher payable must be recomputed from earned share, confirmed payouts, and documented recovery/offset events. No deduction from future teacher earnings without an explicit manager-approved, auditable offset policy.

## Required event and ledger model (conceptual)

Use typed append-only events or separate strongly constrained tables for:
- correction header / audit envelope;
- receipt reversal lines (source receipt, source allocation or source credit, amount, treatment);
- allocation reversal lines (source allocation, amount, credit/refund destination);
- credit adjustment lines (source ledger entry/application, typed reason);
- expense reversal lines;
- payout reversal and actual recovery/offset lines.

Every financial movement must carry the source entity ID and correction ID. Use integer IQD. Do not rely on free-text event types or a generic polymorphic foreign key without enforced source integrity. Prefer explicit foreign keys and CHECK constraints. A source-specific unique/aggregate constraint or serialized RPC must enforce cumulative reversals <= original amount; a simple row CHECK is insufficient.

## Required transaction order

1. Authenticate manager and validate reason, amount, idempotency key and source type.
2. Acquire the same account/student/teacher share lock used by the source writer.
3. Lock source receipt/allocation/credit/expense/payout rows in a deterministic order.
4. Recompute original amount, prior reversals, credit applications, and current remaining amount from persisted ledger events.
5. Reject stale, over-limit, cross-membership, cross-teacher, cross-account or incompatible destination requests.
6. Insert correction header and typed detail rows.
7. Insert compensating credit/share/cash/expense/payable ledger events as required.
8. Commit all rows together; return server-calculated net amounts and correction number.

## Reporting and UI

Manager views must show original event, correction history and net result side by side. Student and guardian views show only their own receipts/credit and any refund status. Teacher views show their own earned-share adjustments, payout reversals and actual recoveries only. Print correction/refund vouchers with unique number, source receipt/voucher number, amount, reason, date, method and manager identity. Do not expose private evidence URLs to unauthorized roles.

## Acceptance and unresolved decisions

The isolated acceptance matrix adds F24 onward. Before writing executable reversal SQL, reconcile existing expense/payout table columns and cash ledger, define how Mastercard refunds are represented and verified, and resolve the teacher payout recovery/offset policy. Until then, payout reversal is deliberately a design contract, not an implemented RPC.

No production SQL, real financial data, test records, merge or deployment is authorized by this document.

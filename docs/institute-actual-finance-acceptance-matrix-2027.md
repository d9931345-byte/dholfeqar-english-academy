# Institute actual finance — isolated acceptance matrix (2027)

Status: test design only. These cases must run against an isolated disposable database or branch environment after the consolidated schema and API are approved. Never seed these amounts into the live Institute database.

## Core accounting cases

| Case | Setup | Action | Expected invariant |
|---|---|---|---|
| F01 | One approved student with one active subject/teacher assignment | Issue a monthly fee | Exactly one fee item for that membership, subject, teacher and month |
| F02 | Same as F01 | Issue the same month again | No duplicate fee item; original teacher snapshot remains unchanged |
| F03 | One student with five active subjects and five assigned teachers | Issue the month | Five fee items, each 200,000 IQD; total billed 1,000,000 IQD |
| F04 | A fee item with no receipts | Read teacher settlement | Teacher earned = 0; unpaid fee remains 200,000 IQD |
| F05 | Allocate 100,000 IQD to one subject | Post an actual cash receipt | Teacher share 60,000; Institute share 40,000 |
| F06 | Allocate 1 IQD | Post receipt | Teacher share 0; Institute share 1; shares reconcile exactly to 1 |
| F07 | Allocate 199,999 IQD | Post receipt | Teacher share 119,999; Institute share 80,000; sum equals 199,999 |
| F08 | Receipt 250,000 IQD; valid subject fees total 200,000 | Post receipt | 200,000 allocated; 50,000 remains student credit; no teacher earning on credit |
| F09 | One subject fee has 50,000 IQD remaining | Attempt allocation 50,001 IQD | Entire transaction rejected; no partial receipt or allocation persists |
| F10 | Receipt amount 100,000 IQD | Submit allocations totaling 100,001 IQD | Entire transaction rejected |
| F11 | Mastercard payment | Missing reference or manager verification | Rejected; no receipt persisted |
| F12 | Cash payment | Mastercard reference or verification flag supplied | Rejected |
| F13 | Student has two active teachers for the same subject | Issue monthly fee | Rejected pending manager resolution; no ambiguous fee item |
| F14 | Student assignment changes from Teacher A to Teacher B after fee issuance | Read old and new periods | Historical fee item and earnings remain with Teacher A; later fee uses Teacher B |
| F15 | Retry an identical receipt submission after a timeout | Re-submit same idempotency key | Exactly one receipt and one set of allocations |
| F16 | Submit same idempotency key with a different payload | Retry | Rejected as key/payload mismatch |
| F17 | Two concurrent receipts allocate against the same remaining fee | Submit simultaneously | No over-allocation; serialized/atomic result |
| F18 | Correct a posted receipt | Post reversal and replacement with reason | Original remains visible; net balances reflect audited correction |


| F19 | Receipt 250,000 IQD with 200,000 allocated and 50,000 unallocated | Read student credit ledger | Persisted credit liability is exactly 50,000; no teacher/Institute share on the credit |
| F20 | Student has credit from more than one receipt | Apply credit to a later subject fee item | Credit is consumed FIFO from source receipts; each applied amount creates one subject allocation tied to its source receipt |
| F21 | Retry same credit application with same key and payload | Submit again after timeout | Original application returned; no duplicate allocation or credit debit |
| F22 | Reuse credit application key with changed allocation payload | Retry | Rejected as key/payload mismatch |
| F23 | Apply more credit than the student's available ledger balance | Submit application | Entire transaction rejected; no partial application persists |
\n## Separation and authorization cases

- Anon and unrelated authenticated users cannot read or write any finance table or call manager finance RPCs.
- A teacher can read only their own approved settlement projection, never manager-wide receipts or another teacher's allocations.
- A student can read only their own posted receipts, allocations, fee summary and credit.
- A verified guardian can read only linked children's approved finance summaries; pending or revoked links return no data.
- Manager-only actions derive the manager identity from `auth.uid()`; no client-supplied manager ID is trusted.
- Finance production views and RPCs never read `institute_finance_test_*` or records marked `is_test=true`.

## Operational acceptance

- Verify receipt numbering under concurrent posting.
- Verify audit timestamps and month boundaries using the Institute-configured timezone.
- Verify cash and Mastercard balances separately and do not invent an opening balance.
- Verify the printed receipt includes student, amount, method, timestamp, receipt number, and Mastercard reference when applicable.
- Verify teacher payout is separate from earned share and requires signed paper receipt, actual receipt date, and manager confirmation before it reduces unpaid teacher balance.
- Verify expenses reduce only the Institute's 40% share.
- Run all cases on iPhone and desktop after database and UI contracts are consolidated.

## Current blocker

The current UI still calls legacy receipt RPCs. The review-only per-subject finance SQL is not deployed and does not yet expose the idempotent receipt API described by F15–F16. These tests are acceptance requirements, not evidence that the implementation already passes.


## Append-only correction and reversal cases

| Case | Setup | Action | Expected invariant |
|---|---|---|---|
| F24 | Receipt has unused student credit | Partially refund the unused amount | Credit is reduced by exactly the refund; no share is created; original receipt remains visible |
| F25 | Receipt has both allocated and unallocated amounts | Refund across both portions with explicit source lines | Allocation shares and credit liability are reversed exactly; line totals equal refund |
| F26 | One allocation generated teacher 60% and Institute 40% | Reverse part of that allocation | Both shares are reversed proportionately from stored historical share amounts; no rounding drift |
| F27 | Allocation was reversed back to student credit | Apply that credit to a different valid fee item | New allocation references the original receipt source; no second receipt is created |
| F28 | Original receipt already has a partial reversal | Attempt cumulative reversals above receipt amount | Entire correction rejected; original and prior correction remain unchanged |
| F29 | Credit from a source receipt has already been applied | Attempt to refund more than the source's unused credit | Rejected; applied credit must first be reversed with its linked allocation and share effects |
| F30 | Credit application created an allocation and teacher share | Reverse the credit application | Linked allocation and exact teacher/Institute shares are reversed atomically; credit is restored once |
| F31 | Posted Institute expense | Reverse part or all with reason | Original expense remains; only Institute 40% balance is restored |
| F32 | Confirmed signed teacher payout | Record a payout correction without actual money recovery | No cash is falsely restored; payable/recovery status remains explicitly auditable |
| F33 | Teacher payout money is actually recovered | Record recovery with date, method and evidence | Recovery is recorded as a separate actual movement and linked to original signed voucher |
| F34 | Correction request times out | Retry same key and same payload | One correction only; original correction number/result returned |
| F35 | Reuse correction key with changed amount/source | Retry | Rejected as idempotency payload mismatch |
| F36 | Two managers/actions race to reverse the same source balance | Submit concurrently | Serialized result; cumulative reversal never exceeds original unreversed amount |
| F37 | Correction references another student's receipt/allocation | Submit | Rejected; membership and source ownership are checked server-side |
| F38 | Unauthorized user submits or reads correction details | Attempt RPC/table access | Denied; evidence and correction detail remain role-scoped |

These cases are acceptance requirements only. They have not been run.


## Cashbox, Mastercard settlement and reconciliation cases

See the detailed C01–C30 cases in `docs/institute-cash-mastercard-settlement-reconciliation-review-2027.md`. These extend F01–F38 and W01–W14; they are not test results. The suite must verify pending-versus-settled card states, unique settlement matching, cash counts and variances, source-linked cash/card outflows, no double debit for payroll, signed teacher payout evidence, idempotency, shared locks and no inferred opening balance.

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

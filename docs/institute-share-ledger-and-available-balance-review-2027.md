# Institute 40% share ledger and available-balance model — 2027

Status: review architecture only. This is not a production migration and does not authorize SQL execution.

## Accounting rule

The Institute share is earned only when an actual student receipt amount is successfully allocated to a specific issued subject fee item. For each allocation:
- teacher entitlement is the stored 60% amount;
- Institute entitlement is the exact remaining 40% amount;
- both values are stored on the immutable allocation/share event in whole IQD;
- unallocated receipt credit, unpaid fees, planned instalments and unverified Mastercard transactions create no Institute share.

The Institute share is an earned accounting balance, not necessarily cash in hand. Cash and Mastercard settlement/reconciliation must be reported separately from earned share.

## Canonical ledger entries

The canonical design uses an append-only Institute share ledger with typed, source-linked entries. Each row contains:
- immutable ID, membership/academic source context where applicable;
- event type with a constrained vocabulary;
- signed whole-IQD delta;
- source allocation ID and original receipt ID for earned share;
- correction/reversal ID for compensating events;
- expense ID for posted expense events;
- actor, server timestamp, idempotency reference and audit metadata.

Minimum event semantics:
1. allocation_earned: positive Institute share, exactly equal to the stored Institute portion of one actual subject allocation.
2. allocation_reversed: negative Institute share, linked to the exact allocation/reversal line and capped at its unreversed remainder.
3. expense_posted: negative Institute share, linked to one posted expense.
4. expense_reversed: positive Institute share, linked to a reversal of the exact expense amount.
5. No manual balance adjustment in the first release. If later required, it must be a separate manager-only, reasoned, evidence-backed event with an explicit accounting classification and acceptance coverage.

A uniqueness constraint must prevent the same allocation from earning Institute share more than once. Reversal totals must be serialized and cannot exceed the original earned amount. Expense posting must be unique/idempotent and cannot debit more than available share. Do not use client-supplied totals as authority.

## Balance formula

For the whole Institute or a selected accounting period:

available_share_iqd = sum(allocation_earned) + sum(allocation_reversed) + sum(expense_posted) + sum(expense_reversed)

Signed ledger convention:
- allocation_earned positive;
- allocation_reversed negative;
- expense_posted negative;
- expense_reversed positive.

Therefore:
- teacher 60% is never part of this ledger;
- student credit is never part of this ledger;
- unpaid student fees are never part of this ledger;
- a draft expense has no ledger entry;
- a pending or unverified Mastercard payment has no earned share;
- confirmed employee payroll is a distinct liability and must not be silently deducted from teacher earnings or counted twice against Institute share.

The read model must show, separately, gross Institute share earned, allocation reversals, posted expenses, expense reversals, and net available Institute share. Never show only one opaque balance.

## Transaction and locking contract

All operations that can change the available Institute share must use one shared account-level transaction lock:
- actual receipt allocation / credit application;
- allocation reversal;
- expense posting;
- expense reversal.

The exact same lock key and lock order must be used by all writer RPCs. Within the transaction:
1. authenticate manager;
2. acquire the Institute-share lock;
3. lock source receipt/allocation/expense rows in deterministic order;
4. recompute current available share from canonical persisted ledger rows;
5. validate source amount and idempotency fingerprint;
6. insert source event, ledger movement and audit event atomically;
7. return server-calculated totals.

An expense post is rejected if it would make the Institute share negative. Concurrent expense posts must serialize; two requests must never both spend the same balance. An allocation reversal racing an expense must use the same lock so the expense cannot spend share that has just become invalid.

## Cash and Mastercard distinction

The Institute share ledger answers an earned/expenseable accounting question. It is not a cash drawer ledger. Separately reconcile:
- actual cash receipts and cash refunds;
- verified Mastercard receipts and verified card refunds;
- cash expenses and card expenses;
- any bank/card settlement timing or fees if supported by verified records.

Never infer cash-on-hand from the Institute share. Never treat a Mastercard reference as proof of settled funds without the manager verification workflow. Card refunds require a distinct verified refund reference/status and must be linked to the original card receipt.

## Read models and reports

Manager finance view:
- actual allocated receipts;
- teacher 60% earned and paid/unpaid;
- Institute 40% gross earned;
- allocation reversals;
- posted expenses and expense reversals;
- net Institute share available;
- cash in/out and Mastercard in/out separately;
- student credit and unpaid fees separately.

Teacher view: own 60% earnings and confirmed payouts only. It must not expose Institute share or expenses.

Student/guardian view: only own receipt, fee allocation, credit and refund status. It must not expose Institute-wide totals or another student's data.

## Required acceptance cases

| Case | Setup/action | Expected result |
|---|---|---|
| S01 | Actual 100,000 IQD allocation | One Institute ledger credit of 40,000 and teacher earning of 60,000 |
| S02 | Retry same receipt allocation | No duplicate share entry |
| S03 | Unallocated student credit exists | No Institute share entry |
| S04 | Reverse 25,000 of an allocation | Institute share reverses by the stored share corresponding to that allocation slice; teacher share also reverses correctly |
| S05 | Post 10,000 expense from 40,000 available | Available Institute share becomes 30,000 |
| S06 | Attempt expense above available share | Rejected; no expense or ledger movement |
| S07 | Draft expense | No ledger movement |
| S08 | Reverse posted expense | Positive ledger movement restores only the reversed amount |
| S09 | Concurrent expenses contend for one balance | Shared lock prevents overspend |
| S10 | Allocation reversal races expense posting | Shared lock and deterministic order preserve correct nonnegative balance |
| S11 | Teacher payout posted | Does not debit Institute share ledger |
| S12 | Student credit application | Earned share created only for the resulting actual subject allocation, not when credit was first received |
| S13 | Duplicate reversal or over-reversal | Rejected; original event and prior reversals remain intact |
| S14 | Manager report by month | Period and all-time totals reconcile to the same canonical ledger |
| S15 | Unauthorized role reads Institute ledger | Denied |

These are requirements only, not passed tests.

## Blockers before executable SQL

- Reconcile all current actual receipt, allocation, expense, cash/card and payroll schemas and writer functions.
- Choose one canonical source for share events: allocation-derived view or explicit ledger table. Do not maintain two independently writable sources of truth.
- Confirm whether payroll is funded from Institute share and define its exact debit path to prevent double-counting.
- Reconcile the shared advisory lock with every existing writer, including legacy RPCs that may remain callable.
- Define verified Mastercard refund and settlement semantics.
- Add RLS, SECURITY DEFINER owner/search_path, EXECUTE grants, evidence storage policies and role-scoped read models.
- Compile and run concurrency/accounting acceptance tests only in an isolated disposable environment.

No production SQL, financial entries, tests, merge or deployment are performed or authorized by this document.

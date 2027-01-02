# Institute expense ledger and 40% Institute share — 2027

Status: branch-only finance contract. No production schema, RPC, UI integration, or financial records are created by this document.

## Accounting boundary

- Each actual subject allocation is split exactly once: teacher share 60%, Institute share 40%, using whole IQD and a deterministic rounding rule.
- The teacher's 60% is a liability payable to that teacher. It is never available to pay Institute operating expenses.
- Institute operating expenses are charged only against the Institute's accumulated 40% share.
- Student credit that has not been allocated to a subject fee item is not Institute income and cannot fund expenses.
- Unpaid fees, planned instalments, pending Mastercard payments, unverified card references, and unallocated cash do not create Institute share.
- Do not create an opening balance or infer cash-on-hand from historical UI totals. Start balances from verified ledger entries only.

## Expense categories

Manager-configurable categories may include:
- staff salaries and administrative wages (excluding teacher 60% settlement);
- electricity and generator/fuel;
- rent and premises;
- internet and communications;
- transport and vehicle operating costs;
- supplies, cleaning and maintenance;
- approved miscellaneous operating costs.

Each category has a stable ID, Arabic display label, active flag, and optional notes. Disabling a category must not erase historical expenses. The manager can add a new category without rewriting old entries.

## Expense record

Every posted expense records:
- immutable expense ID and sequential human-readable voucher number;
- expense date and accounting period;
- category ID and category-name snapshot;
- amount in whole IQD, strictly positive;
- payment method (cash, Mastercard, or another explicitly configured method);
- payee/vendor name and optional reference;
- description and supporting receipt/invoice attachment reference when available;
- created by, created timestamp, and manager confirmation timestamp;
- idempotency key and request fingerprint;
- status: draft, posted, reversed.

Drafts do not affect any balance. Only a manager-posted expense affects the Institute expense ledger. A posted expense is never deleted; correction requires an append-only reversal with a reason and manager audit data.

## Balance calculations

For a selected period and all-time view, calculate separately:
- actual subject allocations;
- teacher 60% earned;
- Institute 40% earned;
- posted expenses charged to Institute share;
- reversals of Institute expenses;
- net Institute share remaining after expenses;
- teacher earnings, teacher payouts and teacher unpaid balances;
- unallocated student credit;
- actual cash receipts and verified Mastercard receipts, separately;
- cash expenses and card expenses, separately, where the payment method is recorded.

Formula:
- Institute share available before expenses = sum of actual allocated Institute 40% shares minus approved reversals.
- Net Institute share after expenses = Institute share available before expenses minus posted Institute expenses plus expense reversals.
- Do not allow a posted expense to exceed the available Institute share unless the manager explicitly enables a separately audited payable/advance workflow. The first release must reject an expense that would make the available Institute share negative.
- Teacher unpaid balance is calculated independently from teacher earnings and confirmed teacher payouts. Institute expenses never reduce it.

## Transaction and security rules

- Manager-only create, post, reverse and read-all actions. Derive manager identity from auth.uid().
- Lock the Institute ledger balance inside the same transaction when posting an expense; concurrent expenses must not overspend the available Institute share.
- Idempotent post: retry with same key and same payload returns the original expense; same key with changed payload is rejected.
- Expense amount must be a positive whole IQD integer. Reject client-side totals as authority; recompute on the server.
- Every reversal references the original posted expense, requires a reason, and cannot reverse more than the unreversed amount.
- Append-only audit events record actor, timestamp, reason and old/new status.
- Private evidence storage only; never publish vendor invoices or receipts as public files.
- Teachers may not read the manager-wide expense register. Students and guardians have no access to Institute expenses.

## Manager UI contract

- Summary cards: Institute 40% earned, expenses posted, reversals, remaining Institute share.
- Expense form: date, category, amount, payment method, payee, description, attachment.
- Expense register: voucher number, date, category, payee, amount, method, status, evidence, creator.
- Filters: month, category, payment method and status.
- Actions: prepare draft, post, print voucher, open evidence, reverse with reason.
- Never label a draft as paid or posted. Never include teacher 60% in the expenseable balance.
- Monthly report separates Institute 40%, expenses, net Institute share, teacher 60% earned, teacher payouts and student credit.

## Isolated acceptance cases

| Case | Action | Expected result |
|---|---|---|
| E01 | Allocate actual 100,000 IQD to a subject | Teacher 60,000; Institute 40,000 |
| E02 | Post 10,000 IQD electricity expense | Institute share remaining 30,000; teacher unpaid remains 60,000 |
| E03 | Attempt 40,001 IQD expense when Institute share is 40,000 | Rejected atomically |
| E04 | Create expense draft | No ledger balance changes |
| E05 | Post expense then retry same key and payload | One expense only |
| E06 | Reuse key with different amount | Rejected |
| E07 | Reverse a posted expense | Original remains; reversal reason and amount are audited |
| E08 | Attempt to reverse more than remaining unreversed amount | Rejected |
| E09 | Student has unapplied credit only | No Institute 40% and no expense capacity from that credit |
| E10 | Teacher requests Institute expense register | Access denied |
| E11 | Concurrent expenses exceed available Institute share together | Locking prevents negative balance |
| E12 | Report month totals | Teacher 60%, Institute 40%, expenses, credit and actual cash/card receipts remain separate |

## Implementation order and blockers

1. Consolidate actual receipt allocations into a canonical immutable share ledger or verified allocation-derived projection.
2. Add expense categories, expenses, expense reversals and audit events in the consolidated review migration.
3. Add manager RPCs with transaction locks, idempotency and RLS/ACL review.
4. Add manager UI only after exact RPC signatures and result contracts are verified.
5. Run these cases only in the isolated final test phase; remove test data after completion.
6. Do not apply production SQL, merge, or deploy without the manager's explicit approval.


## Canonical Institute share ledger refinement — 2027-01-02

- Added the source-of-truth and balance model in `docs/institute-share-ledger-and-available-balance-review-2027.md`.
- Institute share is not cash-on-hand. Reports must separate earned 40% share from actual cash/card movements.
- Allocation reversals, expenses and expense reversals must be append-only signed ledger events. A draft expense has no balance impact.
- Actual allocation/credit application, allocation reversal, expense posting and expense reversal must use one shared lock to prevent overspending during concurrency.
- Added S01–S15 acceptance requirements. They are not passed tests.
- Employee payroll funding remains unresolved and must be explicitly defined before it can debit the Institute share.


## Employee payroll treatment — 2027-01-02

- Employee and administrative salaries are Institute operating expenses funded only from the 40% Institute share; teacher 60% is excluded.
- Payroll period creation alone does not spend the Institute share. Manager approval recognizes one payroll expense and employee payable.
- Actual payroll payment settles that payable and records cash/card outflow without debiting the Institute share again.
- See `docs/institute-employee-payroll-funding-ledger-review-2027.md` for lifecycle, transaction and W01–W14 acceptance requirements.
- This policy is review-only; current payroll RPC definitions and accounting effects remain to be inspected before implementation.

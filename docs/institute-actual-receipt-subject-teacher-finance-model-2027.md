# GEEL AL-MUSTAQBAL INSTITUTE — actual-receipt subject/teacher finance model (2027)

Status: branch-only accounting specification. This document does not create production tables, execute SQL, insert amounts, apply migrations, merge, or deploy.

## Purpose

Connect each student's selected subject to the manager-confirmed teacher for that subject, then calculate teacher and Institute shares only from money actually received and allocated to that subject. The current production Supabase schema inspection found only the isolated `institute_finance_test_runs`, `institute_finance_test_students`, and `institute_finance_test_receipts` tables among Institute finance-related tables; no canonical real-finance fee, receipt, allocation, expense, payout, payroll, or ledger tables were present. Do not infer that existing UI RPC names mean their backing schema exists.

## Accounting model

1. A fee item is issued per approved student membership, academic period, selected subject, and current confirmed teacher assignment. It snapshots:
   - student membership ID;
   - subject ID and subject name;
   - teacher ID and teacher name at issue time;
   - unit fee (default 200,000 IQD);
   - billed amount and period;
   - assignment reference and issue timestamp.
2. A student payment receipt records only an amount actually received, payment method (cash or manager-verified Mastercard), receipt number, actual received timestamp, recorder, payer/reference and immutable audit metadata.
3. Each receipt is split into receipt-allocation rows linked to one or more fee items. Every allocation references the fee item's subject and teacher snapshot. A receipt can cover multiple subjects; a subject can be paid across multiple instalments.
4. Teacher earned share = 60% of the sum of actual receipt allocations to fee items for that teacher. Institute share = allocation minus teacher share, so integer-IQD rounding always reconciles exactly. No unpaid fee item earns a share.
5. Any receipt amount not allocated to an issued fee item remains student credit. It does not create a teacher earning until later allocated to a subject fee item.
6. A manager-entered instalment is an actual receipt only after confirmation of cash received or external Mastercard verification. Merely entering a planned instalment or due amount must not change cash, teacher earnings, or Institute share.
7. Expenses are charged only against the Institute's 40% share. They must not reduce teacher earnings. Teacher payout is separate from earning: prepare/print voucher, obtain handwritten signature and actual receipt date, then manager confirms; only confirmation posts payout and cash outflow.
8. Corrections are append-only reversals and replacement entries with manager, reason and timestamp. Never delete posted receipts, allocations, expenses, payouts or ledger events.

## Required manager views

- Student account: total fee basis, receipts, allocations by subject, unapplied credit, total paid and remaining due.
- Subject/teacher register: one row per active student-subject-teacher assignment, fee amount, actual allocated receipts, teacher 60%, Institute 40%, and unpaid balance.
- Teacher settlement: per teacher and subject, actual earned, paid, remaining, and signed voucher history.
- Institute finance: actual receipts, allocations, student credit, Institute 40%, expenses charged to Institute share, payroll paid separately, and cash/card balances separately.
- Monthly report: period-bounded totals using the institute's configured timezone.

## Required transaction and security invariants

- Only the authenticated manager can issue fee items, confirm receipts, allocate/reallocate, post corrections, expenses, payroll or payouts.
- Derive manager identity from `auth.uid()`; never trust a client-supplied manager ID.
- A fee item's teacher snapshot is taken from the active confirmed `institute_student_subjects` assignment at issuance. Later teacher changes do not rewrite past fee items or earned shares.
- Receipt posting, allocation, balance updates, receipt numbering and audit events occur atomically with concurrency-safe locks and idempotency protection.
- Allocation cannot exceed receipt unallocated amount or fee-item remaining balance.
- Total allocation + unapplied credit must equal receipt amount.
- Teacher share + Institute share must equal every allocation exactly in whole IQD.
- Test-only tables and any `is_test=true` records must never be queried by production finance views or RPCs.
- No synthetic/example amounts, seeded financial data, opening cash balance, or test fixture may be inserted into real finance tables.
- No production migration is approved by this specification.

## Implementation sequence

1. Reconcile this model against all existing review SQL and every finance RPC referenced by `institute.js`; remove conflicting legacy definitions rather than layering duplicate objects.
2. Design the consolidated, ordered, review-only migration for fee items, receipts, allocations, append-only reversals, expenses, payroll and signed teacher vouchers.
3. Add manager-scoped read RPCs and the subject/teacher actual-receipt table to the manager UI.
4. Add teacher self-finance projection using only that teacher's confirmed assignments and actual allocations.
5. Defer isolated synthetic transaction/security tests to the agreed final test phase; keep all fixtures isolated from real-finance tables and remove them after testing.
6. Review exact migration with the manager before any production SQL. Do not apply, merge or deploy without explicit approval.

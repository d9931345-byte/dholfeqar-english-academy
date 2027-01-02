# Institute cash, Mastercard settlement and reconciliation ledger — 2027

Status: architecture/review contract only. No production SQL, financial records, test data, merge or deployment is authorized or performed.

## 1. Purpose and separate balances

The system must report actual money held or settled, separately from accounting entitlements.

Maintain distinct balances by currency (IQD in the first release) and account:
- **Physical cashbox:** verified opening cash + posted cash inflows - posted cash outflows.
- **Mastercard/bank settled balance:** verified settled card inflows - verified card outflows/refunds - documented fees/adjustments, where bank evidence exists.
- **Mastercard pending:** accepted/authorized but not yet evidenced as settled; informational only and never available cash.
- **Institute 40% share:** accounting entitlement from actual subject allocations less Institute expenses/reversals. This is not cash-on-hand.
- **Teacher 60% payable:** teacher earnings less confirmed signed-voucher payouts and valid adjustments.
- **Student credit liability:** unallocated actual receipt funds owed as student credit; not income and not Institute share.

Never add these balances together or label the Institute share as cash. Never infer an opening cashbox or bank balance from historical tuition, a dashboard total, or the 40% share.

## 2. Canonical append-only cash movement ledger

Proposed canonical table: `institute_treasury_movements` (name provisional until schema preflight). One row represents one actual, evidenced movement of money. Do not use mutable balance columns as the source of truth.

Required fields:
- immutable movement ID and unique movement number;
- account/channel: `cashbox` or a configured `bank_card` account; no invented provider/account;
- movement type from a constrained vocabulary;
- signed integer IQD amount (positive inflow, negative outflow);
- effective movement date and server-created timestamp;
- status: `posted`, `pending`, `reversed` only where reversal is a state projection; posted source rows remain immutable;
- source type and explicit source foreign key where feasible (receipt, refund, expense, teacher payout, payroll payment, settlement, fee/adjustment, opening balance);
- external reference and evidence reference, when applicable;
- actor from authenticated manager identity, reason/notes, idempotency UUID and request fingerprint;
- optional reversal/correction ID linking compensating movements to the original.

Use typed source tables and foreign keys rather than trusting a free-text polymorphic reference. Every movement must be unique/idempotent for its source event. Corrections append compensating movements; never update/delete a posted movement.

## 3. Allowed movement sources and timing

| Event | Cashbox movement | Bank/card movement | Accounting effect |
|---|---|---|---|
| Student cash receipt | Positive only when cash is physically received and manager posts it | None | Receipt liability/allocations; Institute 40% only on subject allocation |
| Mastercard student payment | None | Pending until verified settlement; then positive settled movement | Do not recognize an actual settled receipt or share from an unverified reference alone |
| Cash expense | Negative when actually paid | None | Posted expense debits Institute 40% share once |
| Mastercard expense | None | Negative only after verified card transaction/statement evidence | Posted expense debits Institute 40% share once |
| Cash student refund | Negative on actual handover | None | Reverse source credit/allocation and shares as applicable |
| Mastercard refund | None | Negative only with verified refund/charge evidence | Reverse source credit/allocation and shares as applicable |
| Teacher payout | Negative only after signed paper voucher, actual date, and manager confirmation | Negative only after verified card/bank transfer plus signed voucher and manager confirmation | Settles teacher 60% payable; never debits Institute 40% |
| Employee payroll payment | Negative only when actually paid | Negative only when verified settled | Settles payable already recognized as one Institute expense at payroll approval; no second 40% debit |
| Mastercard settlement | No cash movement unless an actual cash transfer occurs | Transfer/reclassification between pending and settled; do not count as a second income receipt | Settlement status only; no new student receipt or share |
| Card/bank fee | None | Negative only from verified statement | Institute expense/fee treatment must be explicitly categorized; no silent netting |
| Opening balance | Positive/negative opening event only after physical count/statement evidence and manager approval | Same | Separate opening equity/clearing classification; never fabricate |

For card receipts, keep the original payment/receipt identity and the settlement identity distinct. A settlement must not create a second student receipt. If the provider settles net of fees, record gross collection, fee, and net settlement as linked facts only when supported by provider/bank evidence.

## 4. Mastercard workflow — manual until a real integration is approved

No provider API or bank connector is assumed. Until a named provider and verified integration are approved, manager verification is manual.

1. Enter payment attempt/reference and mark it `pending_verification`; do not post it as settled cash or available funding.
2. Manager checks trusted provider/bank evidence outside the platform and records verification actor, verification time, transaction date, exact amount, reference, and evidence attachment/reference.
3. Record a settlement status of `settled` only when the bank/provider statement or equivalent trusted evidence confirms settlement to the specified account.
4. If authorization/payment is declined, expired, duplicated, reversed or disputed, record the relevant status event and do not count it as settled.
5. Refunds require their own verified refund evidence/status and a link to the original card transaction.
6. External reference alone, screenshot without provenance, user assertion, or a boolean `mastercard_verified` alone is not enough to prove settlement.

The current review SQL has `mastercard_verified` plus `external_reference`, but no settlement batch, settlement timestamp/status history, bank account identity, or reconciliation record. That is a material blocker, not a completed card-settlement workflow.

## 5. Reconciliation model

Proposed tables:
- `institute_treasury_accounts`: manager-configured cashbox and bank/card accounts, account type, currency, active flag, masked display label only; no credentials or full card numbers.
- `institute_card_settlement_batches`: provider/bank statement reference, account, statement period, gross/net/fee totals, received date, evidence, status and manager verification.
- `institute_card_settlement_lines`: individual external transaction reference, matched receipt/refund/expense/payout/payroll event, amount, settlement date and match status.
- `institute_treasury_reconciliations`: account, statement/count date, book balance, counted/statement balance, difference, evidence, manager, status and notes.
- `institute_treasury_reconciliation_lines`: matched, unmatched, duplicate or disputed line details.

Reconciliation rules:
- Cashbox reconciliation is a physical count signed/confirmed by the manager. Record counted amount, book amount, variance and reason. A variance is not silently posted as income/expense; manager must explicitly approve a typed adjustment event with evidence.
- Card/bank reconciliation imports or manually records statement lines and matches each external line to one internal event. A match is unique; duplicate external references are flagged, not silently accepted.
- Unmatched deposits, fees, refunds, chargebacks and transfers remain exceptions until classified and evidenced.
- Settlement batch totals must reconcile: gross transactions - verified fees/refunds/adjustments = net statement settlement, according to the provider's actual statement semantics.
- Reconciliation completion does not create a second receipt or expense; it matches and verifies existing source events.
- Never mark a reconciliation complete while unexplained material differences or unmatched items remain; allow manager-approved exception closure with reason/evidence.

## 6. Transaction, lock and authorization contract

Every writer must run atomically:
1. Authenticate manager and derive actor from `auth.uid()`.
2. Validate account, amount, date, source ownership, evidence requirements, allowed status transition and idempotency fingerprint.
3. Acquire the appropriate shared lock(s): treasury account + source receipt/expense/payout/payroll/credit/share as applicable. Define one global lock order and use it in every writer.
4. Lock source rows and verify current unreversed/unpaid/unsettled remainder.
5. Insert source event/status event, treasury movement, related share/payable/credit movement and audit event in one transaction.
6. Return server-computed balances and movement identifiers.

Additional invariants:
- No negative cashbox or settled bank balance in the first release unless an explicitly approved overdraft/credit facility is later modelled; do not infer one.
- Pending Mastercard funds cannot fund expenses or payouts.
- A payout cannot exceed the teacher's confirmed payable; a payroll payment cannot exceed approved payroll payable.
- An expense must pass the Institute 40% share availability check as well as the relevant cash/card account availability check.
- Same idempotency key + same fingerprint returns original result; changed payload is rejected.
- Duplicate source IDs, external transaction IDs, settlement lines and reversal totals are constrained server-side.
- All finance writers use compatible shared locks. Legacy RPCs must be disabled/restricted or proven to obey the same contracts before cutover.
- RLS denies anon and unrelated users; manager-only writes; teacher/student/guardian read models expose only authorized scoped data. Evidence storage must be private and separately authorized.

## 7. Manager dashboard and reports

Show distinct cards/sections, not one blended “balance”:
- Cashbox: opening balance, cash received, cash paid/refunded, book balance, last physical count, variance.
- Mastercard: pending, verified unsettled, settled inflows, settled outflows/refunds, fees, statement balance, unmatched items and last reconciliation.
- Institute share: gross 40% earned, allocation reversals, expenses, expense reversals, net available share.
- Teacher settlement: 60% earned, signed/confirmed payouts, reversals/recoveries, unpaid payable.
- Payroll: approved expense/payable, actual cash/card payments, outstanding payable.
- Student credit and unpaid fees separately.
- All-time and selected-period totals with clear date basis and drill-through to source records.

A cashflow total is not profit. An Institute-share total is not a bank balance. A card pending amount is not available money.

## 8. Isolated acceptance cases

| Case | Setup/action | Expected result |
|---|---|---|
| C01 | Post a cash student receipt | One positive cashbox movement; one receipt; allocations/credit match; share only on allocated subject amounts |
| C02 | Post a Mastercard payment with reference but no manager verification | Pending only; no settled balance, no available cash, no share |
| C03 | Manager verifies payment but settlement evidence is absent | Verified-pending only; still excluded from settled bank balance |
| C04 | Verify actual statement settlement | One linked settled bank/card movement; no second student receipt |
| C05 | Duplicate settlement line/reference | Duplicate flagged/rejected; no second movement |
| C06 | Cash operating expense paid | One cashbox outflow and one Institute-share expense debit |
| C07 | Mastercard expense not yet statement-verified | Pending only; not treated as settled outflow |
| C08 | Verify Mastercard expense on statement | One bank/card outflow; Institute expense debited once |
| C09 | Refund unallocated student credit in cash | Cashbox outflow; credit liability reduced; no share reversal |
| C10 | Refund allocated student fee in cash | Cashbox outflow; exact historical teacher/Institute shares reversed |
| C11 | Mastercard refund without verified refund reference | Rejected/pending; no settled outflow or completed refund |
| C12 | Confirm signed teacher voucher and cash handover | Cashbox outflow; teacher payable reduced; Institute share unchanged |
| C13 | Teacher voucher printed but not signed/confirmed | No payout movement and no payable reduction |
| C14 | Confirm verified card teacher payout | Bank/card outflow; teacher payable reduced; Institute share unchanged |
| C15 | Approve employee payroll | Institute share expense recognized once; payroll payable created; no cash outflow yet |
| C16 | Pay approved payroll in cash | Cashbox outflow; payroll payable reduced; no second share debit |
| C17 | Pay approved payroll by Mastercard | Verified bank/card outflow; payroll payable reduced; no second share debit |
| C18 | Retry a receipt/payment writer after timeout | Same idempotency key returns same movement; no duplicate |
| C19 | Reuse idempotency key with changed payload | Rejected with no new movement |
| C20 | Attempt cash expense above cashbox balance | Rejected; no source post or movement |
| C21 | Attempt card expense using pending settlement funds | Rejected; pending funds unavailable |
| C22 | Two concurrent cash outflows compete for same balance | Shared account lock prevents overspend |
| C23 | Cash count differs from book balance | Difference recorded as reconciliation exception; no silent adjustment |
| C24 | Manager approves evidence-backed cash variance adjustment | One typed adjustment movement; original count and variance remain visible |
| C25 | Card statement line matches an existing receipt | Match is unique; no duplicate receipt or cash movement |
| C26 | Card statement contains an unmatched fee/refund/deposit | Exception remains open until classified/evidenced |
| C27 | Settlement batch gross/fee/net does not reconcile | Batch cannot be marked reconciled without documented exception |
| C28 | Reverse a posted cash/card movement | Original remains; compensating movement linked to correction; no deletion |
| C29 | Unauthorized user attempts to view account/reconciliation evidence | Denied |
| C30 | Opening balance is not counted/verified | No opening movement and no spendable balance inferred |

These are design requirements only and have not been executed or passed.

## 9. Dependencies and unresolved gates

- Preflight exact existing tables, RPCs, triggers, RLS, grants and UI callers; do not assume a referenced legacy RPC exists.
- Decide the actual configured cashbox and bank/card account identifiers only from manager-confirmed real setup.
- Confirm what evidence and settlement statuses the actual Mastercard provider/bank supplies; until then use manual manager reconciliation.
- Reconcile receipt, credit, share, expense, signed teacher payout and payroll writer transactions with a single lock order.
- Resolve refund/chargeback/fee treatment with the actual statement semantics.
- Implement private evidence storage, audit retention and role-scoped read models.
- Compile and run all C cases in an isolated disposable environment only after schema approval; remove test records after each test section.
- Obtain explicit manager approval of the consolidated SQL before any production application.

## 10. Current status

The subject-receipt review SQL currently records a Mastercard receipt when `mastercard_verified=true` and a non-empty external reference are supplied. It does not prove settlement, and does not implement the treasury, settlement batch or reconciliation model above. The UI/RPC inventory documents legacy calls but does not prove those RPCs exist or are safe. This document therefore records the required target contract and known blockers only.

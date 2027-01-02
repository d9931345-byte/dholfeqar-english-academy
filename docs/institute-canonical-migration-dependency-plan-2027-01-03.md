# Institute Canonical Migration Dependency Plan — 2027-01-03

Status: planning artifact only. This document does not create or apply migrations and does not enable any endpoint. It is based on the current `institute-structure-2027` branch source inventory and the existing review documents.

## Safety boundary

- Work remains on `institute-structure-2027`; do not merge to `main` or deploy.
- No live Supabase SQL, DDL, policy, bucket, Auth, account, or data changes are authorized by this plan.
- Public student registration stays stopped until the dedicated server-side intake endpoint, teacher directory, validation, and manager approval transaction are implemented and tested.
- Existing Academy objects and access rules must remain unchanged unless a later, separately approved exact diff proves a necessary dependency.

## Migration order and dependency gates

| Order | Package | Required contents | Depends on | Exit gate |
|---|---|---|---|---|
| 0 | Inventory and baseline | Enumerate every existing Institute table, column, constraint, index, trigger, function signature, owner, grant, RLS policy, storage bucket and caller; classify legacy vs canonical | Live read-only schema snapshot + branch tree | No unknown object or caller; baseline hashes captured |
| 1 | Institute foundation | Canonical cohort 2027, six fixed sections, seven subjects, teacher single-subject constraint, applications, teacher accounts, memberships, student-subject assignment history, audit events | Existing Auth users and approved manager identity; no Academy schema rewrite | Fresh disposable DB installs cleanly; historical assignments preserved |
| 2 | Registration and teacher requests | Dedicated student application and teacher application endpoints; server validation; 11-digit phone; 2+ name components; required address; username rules; subject/teacher preferences; duplicate handling; manager-only approval | Order 1 | Application creates pending record only; no membership or paid access before manager approval |
| 3 | Portal access and sessions | Student, teacher, and verified guardian read models; one-active-session enforcement; teacher-year membership check; guardian child-link isolation | Orders 1–2 | Role simulations prove no cross-student, cross-teacher, or unlinked-child access |
| 4 | Academic operations | Attendance, paper-exam grade entry as default, optional online exams, notices, historical records | Orders 1–3 | Teacher can write only within active assignments; manager audit is complete |
| 5 | Actual finance ledger | Fee items; actual receipts; allocations by subject and assigned teacher; 60/40 split; student credit liability; Institute expenses; employee payroll; Mastercard settlement state and reconciliation | Orders 1–2; authoritative finance model | Atomic/idempotent writes, rounding, concurrency, and balance invariants pass |
| 6 | Signed teacher payout | Draft payable; print voucher; capture signed evidence; store private object; manager verifies signature/date; only then settle payout | Order 5 + private storage policy | No payout marked paid before signed evidence and manager confirmation |
| 7 | UI contract integration | Replace stale RPC names/arguments/result shapes; add upload/download flows; error and retry handling; remove unsafe direct table reads | Orders 2–6 | Every browser call maps to an implemented, tested SQL/Edge contract |
| 8 | Isolated acceptance | Install all migrations in disposable DB; test anon, unrelated auth, student, teacher, guardian, manager; synthetic fixtures only; test each fixed section sequentially and clean its test data after each | Orders 1–7 | All acceptance tests pass; cleanup verified; exact hashes and advisor output reviewed |

## Existing branch items to classify

1. `supabase/migrations/20270102000100_institute_fixed_sections.sql`: currently a small fixed-section function migration, not a complete foundation. Inspect dependencies and preserve its intended six-section rules when consolidating.
2. `supabase/review/institute_actual_subject_receipts_v1_review.sql`: review-only finance proposal. It must not be treated as a production migration. Its function signatures currently differ from legacy RPC calls in `institute.js`.
3. Existing legacy class, capacity, payroll, receipt, and finance RPCs: inventory and explicitly deprecate only after their callers and history dependencies are migrated. Do not drop tables or functions as part of initial consolidation.
4. Academy migrations and `student-auth`: remain Academy-owned. Do not reuse Academy auto-approval for Institute applications.
5. Registration and teacher-request Edge Functions: dedicated source and deployment are absent from the inspected branch inventory; implement and test before reopening intake.

## Finance invariants that must be enforced in the database

- Teacher share is 60% of actual amounts allocated to that teacher's subject fee item; Institute share is 40%.
- Expenses and employee payroll are funded from the Institute 40% share, never deducted from teacher earnings.
- Unallocated receipts remain student credit liabilities until applied to fee items.
- Manual adjustments are append-only and auditable; posted history is not silently edited or deleted.
- Mastercard receipt verification must be server-authoritative and reconciled; a client-supplied boolean is not proof of settlement.
- Teacher payout is not paid until signed paper voucher evidence, actual signed date, uploader, object path, and manager confirmation are recorded.
- Duplicate/retry requests must be idempotent; concurrent receipt and credit operations must share a serialization strategy.
- Reversal/correction entries need typed direction, source linkage, unique idempotency, and cumulative limits before any reversal write is enabled.

## Current blockers

- No complete canonical Institute foundation migration.
- Registration and teacher-request backend source missing.
- Finance review API does not match the current UI RPC contract.
- No verified signed-voucher storage flow or Institute one-device session enforcement.
- Parent verified-child link/read model not proven.
- No PostgreSQL compile, disposable migration, RLS role simulation, or end-to-end evidence.

## Validation checklist before production approval

- [ ] Fetch Supabase changelog and relevant current documentation before implementation.
- [ ] Generate migrations through the approved local Supabase CLI workflow; do not hand-apply to production.
- [ ] Run PostgreSQL parser/compile in disposable environment.
- [ ] Run Supabase security advisors and review every function ACL and search_path.
- [ ] Run role matrix and negative IDOR tests.
- [ ] Test idempotency, concurrency, rollback, allocation limits, rounding, and correction paths.
- [ ] Verify private Storage policies and signed evidence lifecycle.
- [ ] Verify 2027 membership, teacher subject restriction, six-section rules, and assignment history.
- [ ] Test one section at a time and delete all synthetic records for that section before proceeding.
- [ ] Present exact migration hashes and policy/ACL diff for explicit production approval.

## Change log

- 2027-01-03: added dependency-ordered consolidation plan on the development branch.
- 2027-01-03: repaired two literal backslash-n separators in the review-only finance SQL grant/revoke statements. This is a text-format correction only; SQL has not been compiled or executed.

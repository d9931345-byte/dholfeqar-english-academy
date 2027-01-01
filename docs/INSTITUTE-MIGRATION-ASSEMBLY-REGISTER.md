# Institute migration assembly register

Date: 2027-01-01
Branch: `feature/future-generation-institute-private`
Status: source inventory and dependency plan only. No SQL is executable from this register.

## Assembly rule

Do not concatenate all `docs/sql/institute-*.sql` files. The folder contains superseded definitions, repeated RPC versions, and review scripts with their own transaction wrappers. The final migration must be newly assembled from reviewed sections, with exactly one outer transaction and no embedded `BEGIN/COMMIT/ROLLBACK` copied blindly. Every included function must have one authoritative final definition and one final ACL statement.

## Candidate dependency sequence

| Order | Domain | Candidate source files | Assembly decision |
|---|---|---|---|
| 00 | Preflight | `docs/sql/institute-schema-reconciliation-review.md` | Convert findings into explicit preflight checks; not SQL. |
| 01 | Membership foundation | `institute-phase1-foundation-review.sql` | Canonical four-type membership and atomic student approval/rejection. Recheck four-name constraint against live data and UI. |
| 02 | Academic organization | `institute-academic-organization-review.sql` | Subjects, classes, assignments and manager allocation. Depends on order 01. |
| 03 | Teacher identity | `institute-teacher-identity-roster-review.sql`, `institute-teacher-roster-projection-review.sql` | Reconcile identity mapping, approved membership and minimal roster projection. Confirm all trigger/function dependencies. |
| 04 | Guardian identity and links | `institute-guardian-link-rpcs-review.sql`, `institute-academic-operations-guardian-review.sql` | Reconcile to the single membership model; do not create a second guardian-link schema. |
| 05 | Timetable v2 | `institute-group-timetable-v2-review.sql`, `institute-group-timetable-audit-v2-review.sql` | Use group session + roster snapshot and audited reschedule/cancel. Do not include older lifecycle draft. |
| 06 | Attendance v2 | `institute-group-attendance-v2-review.sql`, `institute-group-attendance-read-v2-review.sql`, `institute-group-attendance-audit-read-v2-review.sql` | Include matching v2 FK, read and audit contracts; verify class_id and attendance_record_id outputs used by UI. |
| 07 | Teacher notes | `institute-teacher-note-save-audit-v2-review.sql`, `institute-teacher-notes-teacher-read-v2-review.sql`, `institute-teacher-notes-audit-read-v2-review.sql` | One audited save/update/archive model plus scoped teacher, student/guardian and manager readers. |
| 08 | Assessments | `institute-group-assessments-v2-review.sql` | Class+subject+teacher model with frozen roster. Reconcile any separate result reader definitions before including. |
| 09 | Finance tables | `institute-finance-review.sql` | Tables and manager policies only; reconcile table names/columns and all FK dependencies. |
| 10 | Finance receipt posting | `institute-finance-rpcs-review.sql`, `institute-monthly-fees-review.sql` | Inspect for overlap and select one authoritative monthly fee issuance and receipt-posting definition. |
| 11 | Finance expenses/payroll/legacy payout | `institute-finance-settlement-review.sql` | Keep only verified expense and payroll workflows. Legacy immediate payout definition must not remain callable; if retained for dependency reasons, follow with explicit revoke and confirm no UI call site. |
| 12 | Signed teacher payout | `institute-teacher-payout-acknowledgement-v2-review.sql`, `institute-teacher-payout-retire-legacy-rpc-v2-review.sql` | New voucher prepare/cancel/confirm/list is the sole manager UI workflow; apply final ACL after all legacy definitions. |
| 13 | Finance read models | `institute-manager-finance-read-v2-review.sql`, `institute-manager-receipts-payroll-read-v2-review.sql`, `institute-manager-expense-history-v2-review.sql`, `institute-manager-finance-options-employees-v2-review.sql`, `institute-manager-payroll-setup-v2-review.sql`, `institute-teacher-finance-self-read-v2-review.sql`, `institute-teacher-payout-history-self-read-v2-review.sql`, `institute-parent-finance-read-v2-review.sql` | Include only after their referenced tables and functions; check exact signatures against all HTML/JS callers. |
| 14 | Manager read models | `institute-manager-application-read-v2-review.sql`, `institute-manager-dashboard-metrics-v2-review.sql`, `institute-manager-class-management-v2-review.sql`, `institute-manager-identity-oversight-v2-review.sql` | Manager-only bounded reads/writes after base tables exist. |
| 15 | Role finance access | `institute-finance-student-access-review.sql`, `institute-finance-teacher-access-review.sql` | Review against parent/teacher self-read RPCs; avoid broad table grants and duplicate policies. |
| 16 | Reporting | `institute-finance-reporting-review.sql` | Defer until timezone and monthly boundary are explicitly selected; no ambiguous monthly totals in first release. |
| 17 | Final ACL and assertions | `institute-teacher-payout-retire-legacy-rpc-v2-review.sql` plus all per-function ACLs | Consolidate grants/revokes after all definitions; assert no unintended PUBLIC/anon execute. |

## Files not to include as-is

These are not authoritative migration inputs without a documented extraction/adaptation decision:

- `institute-registration-review.sql`: earlier application column and membership assumptions conflict with verified production schema.
- `institute-registration.sql`: inspect for any unique surviving registration logic; do not include wholesale.
- `institute-approval-workflow-review.sql` and `institute-student-approval-rpc-review.sql`: compare against Phase 1 approval RPCs; do not duplicate approval functions.
- `institute-canonical-membership-proposal-review.sql` and `institute-canonical-membership-table-review.sql`: superseded membership proposals.
- `institute-class-teacher-assignment-review.sql`: compare against academic organization; retain only unique compatible logic.
- `institute-guardian-links-review.sql`: compare against guardian link RPC design; avoid duplicate link schema.
- `institute-independent-teacher-registration-review.sql`: separate teacher application/provisioning path; reconcile Edge Function and canonical membership lifecycle before inclusion.
- `institute-attendance-rpcs-review.sql`, `institute-timetable-attendance-review.sql`, `institute-timetable-notes-rpcs-review.sql`: older shapes; no direct inclusion alongside v2.
- `institute-group-timetable-lifecycle-v2-review.sql`: superseded by timetable audit v2.
- `institute-assessments-results-review.sql`, `institute-assessment-result-rpcs-v2-review.sql`: compare and extract only logic that is not already represented in group assessment v2; no duplicate result RPCs.

## Mandatory static checks before the consolidated SQL is authored

- Every `CREATE TABLE` / `ALTER TABLE` target exists once in the dependency graph.
- Every FK target is created before its dependent table.
- Every trigger function exists before trigger creation; trigger names are unique.
- Every RPC called by the browser has one final signature, return shape, grant and RLS path.
- All `SECURITY DEFINER` functions have explicit trusted owner, empty/fixed search_path, schema-qualified object references, manager/role authorization, and least-privilege EXECUTE grants.
- All role reads are scoped in SQL, not merely filtered in JavaScript.
- Teacher authorization requires active mapping + active teacher + matching approved canonical teacher membership.
- Guardian reads require an active verified link on every call.
- Attendance and assessment history uses the immutable session/roster or publication snapshot.
- Finance outflow writers share `pg_advisory_xact_lock(hashtext('geel_future_institute_share_spend'))` where they validate account balance; the same lock is retained in voucher prepare/confirm and all future outflow/reversal paths.
- Receipt/payout voucher and ledger posting is atomic and idempotent where applicable.
- Legacy `institute_pay_teacher` has no unintended executable path after final ACL.
- Exactly one outer transaction; no accidental nested transaction boundaries or `ROLLBACK` left in a candidate migration.
- Rollback/recovery plan covers schema and data, not only dropping functions.

## Explicit unresolved items (must be settled in the candidate)

1. Receipt reversal implementation remains open, but its policy is decided: preserve historic signed teacher payouts, reverse the student receipt/allocation and Institute share through audited append-only entries, and place already-paid teacher share in a separate pending settlement for manager review. No automatic teacher deduction. Block reversal until this can be represented atomically.
2. Approved opening cash/card balance and account reconciliation.
3. Monthly timezone and academic-year boundary.
4. Whether employee login is in first release; if not, omit employee membership provisioning beyond the canonical type allowance until needed.
5. Guardian identity provisioning and teacher approval provisioning path.
6. Any notification provider, consent, delivery cost and retry policy; otherwise defer notifications.
7. Printer hardware/paper width and print acceptance.

## Current result

This register gives the migration assembly order and exclusions. It does not claim the SQL has been merged, parsed by PostgreSQL, tested, or deployed. The next engineering task is to inspect each candidate file's full definitions and reconcile exact dependencies, then author a single review-only migration candidate.


## Finance source inspection — concrete reconciliation findings

The full source definitions were inspected for the finance table foundation, receipt posting, settlement workflows, signed teacher payout vouchers, legacy payout retirement, and manager finance read models. These remain review-only artifacts; no SQL was executed.

### Confirmed assembly decisions

- Keep the signed voucher workflow as the only supported manager teacher-payout path: prepare → obtain physical teacher signature → confirm/post. The legacy `institute_pay_teacher(uuid,integer,text,text,text,boolean)` definition in `institute-finance-settlement-review.sql` must not be left executable to browser roles after the final voucher functions are present.
- Keep expense and payroll payment workflows from `institute-finance-settlement-review.sql`, but consolidate their transaction-lock and 40% Institute-share accounting checks with the signed payout path.
- The voucher source adds `institute_teacher_payouts.voucher_id` before the confirm RPC inserts that column. Preserve this dependency order and its unique constraint in the final candidate.
- The receipt-posting RPC uses student-row locking and fee-item locking for FIFO allocation; it writes receipt, allocations, teacher earnings, credit, cash ledger and audit in one transaction.
- Expense, payroll and voucher prepare/confirm use the shared advisory lock key `geel_future_institute_share_spend`. The final candidate must preserve one identical lock key for every competing Institute-share/account outflow writer.

### Blocking findings to resolve before migration assembly

1. **Receipt idempotency race:** the receipt RPC checks `idempotency_key` before insert, while the unique constraint is the final concurrency guard. A simultaneous retry can still surface a unique-violation error rather than return the already-posted receipt. Add a concurrency-safe conflict/re-read path and test same-key retries.
2. **Credit application exists as a candidate, but needs reconciliation:** `institute-monthly-fees-review.sql` defines `institute_generate_monthly_fee()` and its header/body indicate FIFO application of receipt-origin credit to newly generated monthly fee items, with allocations and teacher earnings. It is therefore incorrect to classify credit application as wholly absent. Still inspect the complete function for credit ledger consumption, audit coverage, deterministic rounding, rollback, and concurrency against receipt posting before marking it closed.
3. **Receipt reversal is absent:** apply the decided pending-settlement policy above. No reversal RPC/table currently closes this requirement; reversal must remain blocked until the pending teacher-share settlement can be recorded atomically and audited.
4. **Manager finance view source located:** `institute-finance-reporting-review.sql` defines `institute_finance_dashboard_v`, `institute_finance_monthly_v`, `institute_student_balance_v`, and `institute_teacher_balance_v`. Include this source after finance tables and reconcile its PostgreSQL 15+ `security_invoker` requirement, RLS behavior, grants, and monthly-period semantics before including manager wrappers. Opening balances remain intentionally excluded pending a verified opening-balance workflow.
5. **Teacher payout authorization:** voucher prepare/confirm currently validates active teacher identity, but the consolidated security contract must also require the corresponding active teacher account mapping and approved canonical teacher membership, consistently with the teacher self-read/roster rules.
6. **Payout history compatibility:** the voucher confirm RPC inserts `voucher_id` into `institute_teacher_payouts`; the self-read history RPC and any older payout reader must be checked against that final table shape and confirmed-only semantics.
7. **Salary category consistency:** the expense table constraint permits category `salaries`, while the expense-posting RPC rejects it and directs salary payments to payroll. Align the table constraint, manager UI options and RPC validation so salary cannot be double-counted.
8. **Manager option/read dependencies:** manager finance options join memberships to applications and the dashboard wrappers read aggregate views. Confirm these joins and view grants/ownership in the consolidated migration; never compensate with browser-side direct joins.

### Finance readiness boundary

The finance source set is **not ready for a final migration candidate** until the above dependencies and gaps are resolved. The currently supported design is flexible IQD installments, FIFO allocation, student credit retention, manual cash/Mastercard verification, 60/40 earnings, Institute-only expense/payroll spending, and signed teacher payout acknowledgement. Credit application is drafted in the monthly-fee generation RPC and remains subject to static reconciliation and later tests; reversal/pending settlement and opening balances remain unresolved implementation work. The reporting-view source has been located and is awaiting dependency/security reconciliation. All tests remain deferred to the single comprehensive final test phase requested by the manager.


## Portal-to-RPC static integration review

The manager, teacher, student and guardian HTML/JS sources were scanned for Supabase RPC calls and page navigation. This is source inspection only; no browser or database test was run.

### Confirmed portal contracts in source

- Manager UI calls the application approval/rejection, class, teacher-account, guardian-link, assessment, receipt, expense, payroll and signed teacher-payout RPC families.
- Teacher UI calls timetable, lesson attendance, attendance correction, teacher notes, assessments/results, teacher finance self-read and payout-history self-read.
- Student UI calls academic profile, timetable, lesson attendance, published assessment list and shareable teacher notes.
- Guardian UI calls verified-child listing, timetable, attendance, published results, fee summary, receipt history and shareable notes.

### Navigation issue to resolve

- The teacher portal currently contains a direct link to `institute.html`, which is the manager portal. That can expose an inappropriate route in the teacher experience even if manager RPCs are separately protected. Replace it with a neutral institute portal/back destination (`institute-portal.html`) after confirming the desired navigation and preserve session behavior. The route must not be treated as an authorization control; every manager RPC remains manager-only.

### RPC inventory gaps to reconcile

- Guardian UI calls `institute_list_guardian_group_results_v2` and `institute_list_my_verified_children_v2`. The first targeted SQL sources inspected so far expose guardian finance, notes, timetable and attendance RPCs, but these two exact definitions have not yet been located in the authoritative candidate inventory. Search the full SQL directory and reconcile exact signatures/return columns before release.
- The manager and teacher assessment UI RPC names must each be matched to one authoritative function definition in the consolidated SQL. Do not infer that the assessment v2 source covers every reader/writer solely from its filename.
- The browser call `institute_list_manager_teacher_payout_vouchers_v2` must be matched to its exact definition and output shape, including status and voucher identity, before the payout screen is declared integrated.
- Check every browser RPC against exact argument names and return fields, not just function-name presence. Any mismatch is a release blocker.

### Security boundary

The portal pages are navigation and presentation only. They do not establish role authority. Manager, teacher, student and guardian authorization must be enforced in the SQL RPC on every call, with verified active membership/teacher mapping/guardian link checks. Direct links and hidden buttons are not security controls.

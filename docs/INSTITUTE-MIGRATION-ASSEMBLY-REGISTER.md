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

1. Safe receipt reversal and pending settlement representation for already-paid teacher share.
2. Approved opening cash/card balance and account reconciliation.
3. Monthly timezone and academic-year boundary.
4. Whether employee login is in first release; if not, omit employee membership provisioning beyond the canonical type allowance until needed.
5. Guardian identity provisioning and teacher approval provisioning path.
6. Any notification provider, consent, delivery cost and retry policy; otherwise defer notifications.
7. Printer hardware/paper width and print acceptance.

## Current result

This register gives the migration assembly order and exclusions. It does not claim the SQL has been merged, parsed by PostgreSQL, tested, or deployed. The next engineering task is to inspect each candidate file's full definitions and reconcile exact dependencies, then author a single review-only migration candidate.

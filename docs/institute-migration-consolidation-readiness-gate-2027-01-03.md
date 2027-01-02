# Institute Migration Consolidation Readiness Gate — 2027-01-03

Scope: static inspection of the complete tracked supabase tree, the fixed-section migration, the finance review SQL, and current manager UI call sites. No database execution, test data, source-code behavior change, merge, or deployment.

## 1. Backend source inventory

The branch currently tracks Academy SQL/setup files and three Academy migrations; one Institute fixed-section migration containing two functions; one review-only finance SQL file containing finance tables and four functions; and Edge Function source for student-auth and send-push-notification.

The tree does not contain a consolidated Institute foundation migration or dedicated Institute registration/teacher-request Edge Function source. The live project also did not show those two Institute endpoints deployed in the previous read-only inventory.

## 2. Confirmed finance API mismatch

The current institute.js manager UI calls legacy contracts including institute_post_student_receipt, institute_list_manager_receipts_v2, institute_pay_teacher, institute_post_expense, and legacy finance dashboard/options/payroll functions.

The review-only finance SQL defines a different receipt API: institute_post_actual_receipt_v1, institute_apply_student_credit_v1, institute_issue_monthly_subject_fees_v1, and institute_list_manager_fee_items_v1.

The reviewed SQL does not define the legacy receipt, payout, expense, payroll, or manager receipt-list contracts used by the current UI. Therefore the presence of the review SQL cannot make the current finance UI operational. Exact caller arguments, result shapes, and UI flows must be migrated together against one canonical schema.

## 3. Confirmed SQL text defect

The finance review SQL contains literal backslash+n characters in the middle of SQL statements on the grant/revoke lines near the end of the file. The text includes the characters semicolon, backslash, n, then revoke/grant as literal characters on the same physical lines. This is not a normal newline separator. It must be corrected and the full SQL must pass a PostgreSQL parser/compile test in an isolated disposable database before any approval for production use.

The SQL currently contains credit_reversal as a permitted credit-ledger entry type with only a loose source-presence check. It does not constrain positive/negative direction, require a unique reversal key, or define cumulative reversal limits. Do not enable reversal writes until a typed append-only correction contract is added.

## 4. Missing validation evidence

- No package manifest or tracked test runner was found at repository root in the inspected branch tree.
- No PostgreSQL compile result or disposable-database migration test is recorded.
- No pgtap/role simulation evidence is recorded for anon, unrelated authenticated, student, teacher, verified guardian, and manager.
- No integration test demonstrates the manager UI contracts against the review SQL.
- No runtime test demonstrates teacher payout signature evidence, student receipt proof, Institute session enforcement, or guardian isolation.

## 5. Required safe implementation order

1. Establish one canonical Institute schema baseline and ordered migration sequence. Explicitly mark legacy class/capacity tables and old APIs as deprecated; preserve teacher assignment and finance history.
2. Build missing application intake and teacher-request endpoints plus canonical request/account provisioning contracts. Keep public registration stopped until server-side validation and manager-only activation exist.
3. Consolidate actual receipt, persistent credit, allocations, Institute 40% share, teacher 60% earnings, expenses, employee payroll, and signed teacher payout voucher lifecycle into one dependency-ordered SQL set.
4. Reconcile all browser RPC names, arguments, return shapes, and error handling against the canonical SQL; remove stale direct table reads where a scoped read model is required.
5. Compile and apply the full migration only in a disposable Supabase/PostgreSQL environment. Run deterministic retry/concurrency, rounding, history, and role-isolation tests with synthetic fixtures.
6. Review exact migration hashes, policy/ACL diffs, and test evidence before asking for approval to touch production. Production Supabase remains untouched until explicit approval.

## 6. Safety statement

This is a readiness assessment only. No live SQL was executed; no production table, function, policy, bucket, account, receipt, payout, or student data was changed.
# Institute production data-surface inventory

Date: 2027-01-01
Project: production Supabase `zgaedqrrbneesvlsuylp`
Inspection type: read-only metadata inspection. No production data or schema changed.

## Current production Institute tables

The public schema inventory currently contains these Institute tables:
- `institute_admins`
- `institute_applications`
- `institute_teachers`
- `institute_teacher_applications`
- `institute_teacher_accounts`
- `institute_teacher_logins`

The following expected operational data surfaces were not present as public tables at the time of inspection:
- canonical student/teacher/guardian/employee memberships;
- guardian-to-child verified links;
- attendance and class timetable;
- student grades/results;
- class and subject assignment records;
- Institute balances, payments, receipts, teacher settlements, payroll and expenses.

This means the current production database does not yet provide the complete data model needed by the planned student, guardian, teacher and finance dashboards. A page or placeholder card for these features must not be presented as a working live feature until the backing schema, access policies, and workflows exist.

## Existing application privacy

The live `institute_applications` row contains student contact details, home address, guardian name and guardian phone, in addition to academic choices and application status. The existing applicant/manager SELECT policy is appropriate as a starting boundary, but it is not a teacher roster policy. Do not grant teachers direct access to the application table.

A separate minimal teacher roster projection is required. It should expose only the minimum fields required for teaching and must not expose home address, guardian phone, or financial data.

## Teacher application and login boundary

`institute_teacher_applications` and `institute_teacher_logins` both have RLS enabled, and the inspected `pg_policies` result contained no policies for either table. They should be treated as closed to client roles for now. The correct next step is to design manager/applicant access explicitly, not to add broad authenticated policies.

`institute_teacher_accounts` has manager-read and active-owner-read policies. Its current aggregate row count was zero during inspection. It remains the existing mapping table and must be reused.

## Grants caution

Metadata inspection confirmed RLS is enabled on all six Institute tables. The grant inventory returned privilege names but did not distinguish every grantee in a useful way; therefore this audit does not claim that direct grants are least-privilege. Before release, inspect `information_schema.role_table_grants` grouped by grantee and reconcile grants with RLS policies. RLS and SQL grants are separate controls.

## Build order based on verified gaps

1. Finalize the canonical membership model without creating a parallel application or teacher identity system.
2. Add manager-controlled guardian links and class/subject assignment data.
3. Add attendance and grade records with student/guardian/teacher scope enforced in RLS.
4. Add finance ledger, receipt, teacher settlement, payroll and expense records. Preserve the agreed 60% teacher / 40% institute split, with expenses charged to the institute share, and record actual payments only.
5. Add narrowly scoped views/RPCs for each dashboard; do not expose raw sensitive application rows to teachers or guardians.
6. Add positive and negative access tests for manager, student A/B, teacher A/B, guardian A/B, unrelated authenticated user, and anon.
7. Connect dashboard pages only after the backing schema and tests are approved.

## Release boundary

This is an inventory and implementation plan, not a migration. No DDL, RLS policy, grant, row, or deployment was changed. Production release still requires a separate explicit approval after the migration and test plan are reviewed.

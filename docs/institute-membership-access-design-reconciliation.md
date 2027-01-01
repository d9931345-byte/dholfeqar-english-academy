# Institute membership and access design reconciliation

Date: 2027-01-01
Status: development review only; no production SQL executed.

## Why the existing SQL drafts cannot be combined or deployed

The production application schema is already established and differs from the registration draft:
- Production uses `stage`, `gender`, `branch`, and `subject_choices`.
- The registration draft introduces `track`, `academic_branch`, and `requested_subjects`, and attempts to create `institute_applications` again.
- Production already has its own status and metadata constraints and a pending-application partial unique index. Do not replace or duplicate these.

The approval draft assumes a membership table with an `application_id` column and a student-only model. The canonical membership proposal instead allows four membership types and has additional approval state. Approval SQL must be rewritten against one final schema, not patched onto either draft.

The initial teacher identity draft was incompatible with the production schema and has since been replaced on the development branch:
- Production `institute_teacher_accounts` already exists with columns `id`, `teacher_id`, `user_id`, `is_active`, `created_by`, `created_at`, and `updated_at`; it has a unique constraint on `teacher_id` across all rows.
- The replacement `docs/sql/institute-teacher-identity-roster-review.sql` does not recreate that table. Following the manager's one-subject-per-teacher rule, it proposes a partial unique index for one active teacher mapping per Auth user and a manager-only linking RPC.
- The replacement remains review-only. It has not been executed or tested against isolated identities. In particular, deactivation and relinking need a deliberate history policy because the existing unique `teacher_id` constraint prevents inserting a second mapping row for that teacher.
- Do not use the superseded initial teacher SQL from history.

The guardian-link draft is structurally closer to the canonical model, but its membership RLS assumptions and trigger access need tests before release. In particular, a SECURITY INVOKER trigger function will execute under the invoking user's RLS visibility; manager-only access to membership rows can make trigger validation fail for non-manager users. Keep all link writes manager-only and test the trigger as the actual manager role, or redesign the validation path carefully. Do not grant broad membership visibility to solve this.

## Production grants and RLS observations

A grantee-specific read-only grant inventory showed:
- `institute_applications`: authenticated has INSERT and SELECT only; no direct UPDATE grant was listed. Manager update policy exists, but the missing UPDATE grant means a direct client update cannot work until deliberately granted. Prefer a narrowly scoped approval RPC over broad UPDATE grant.
- `institute_admins`: authenticated has SELECT only, protected by own-row RLS.
- `institute_teacher_accounts`: authenticated has SELECT only; manager-read and active-owner-read policies exist. No authenticated write grants were listed.
- `institute_teacher_applications`: no authenticated table privileges were listed; RLS is enabled and no policies were returned.
- `institute_teacher_logins`: no authenticated table privileges were listed; RLS is enabled and no policies were returned.
- `institute_teachers`: authenticated has SELECT, INSERT, UPDATE, DELETE grants, but RLS policies restrict write operations to the manager and SELECT to active teachers or manager. Keep both grant and policy layers in the security review.

This is why a generic list of table privilege names is insufficient: grantee-specific grants and RLS policies must be reviewed together.

## Required design corrections before writing the canonical migration

1. Define a single membership table with exactly one schema, one set of foreign keys, and four membership types.
2. Keep the production application columns unchanged; student membership points to the existing application id.
3. Use the existing teacher-account mapping table. The one-active-mapping-per-user index remains review-only and must be preceded by a read-only duplicate check against current production rows and explicit design review.
4. Define one canonical student-subject/class allocation schema. Do not mix the two incompatible draft shapes.
5. Add an approval RPC that is manager-only, locks the pending application, updates its review metadata and creates the student membership atomically. Ensure it handles safe retries and existing memberships.
6. Add a manager-only guardian-link RPC/trigger path. Guardian and student clients receive SELECT only for verified links that directly involve their own approved membership.
7. Use a minimal teacher roster endpoint/view; never grant teacher access to `institute_applications`.
8. Add a controlled grant plan for every new table/view/RPC. Never grant table-wide access simply to make a dashboard query work.

## RLS test cases to implement

Use synthetic users in a dedicated test environment. The tests must prove both allowed and denied access:

- Manager: can review applications, approve/reject, create memberships, assign teachers/classes, verify/revoke guardian links, and inspect finance.
- Student A: sees only their own approved membership, assigned classes/subjects, attendance, grades, receipts, and balance.
- Student B: cannot read any Student A record.
- Teacher A: sees only their active assignment and the minimum roster projection for that assignment.
- Teacher B: cannot see Teacher A's roster or assignment.
- Both teachers: cannot select application rows, guardian phone, home address, or student finance.
- Guardian A: sees only verified links and permitted records for children linked to their own approved guardian membership.
- Guardian B: cannot see Guardian A's children or pending/revoked links.
- Unrelated authenticated user: sees no Institute private rows.
- Anonymous: cannot read private Institute data or call manager RPCs.
- Suspended membership, inactive teacher mapping, ended assignment, or revoked guardian link: immediately loses access.

Also test concurrency on approval and assignment capacity; test manager RPC execution with the actual authenticated JWT claims; test that all SECURITY DEFINER functions have a fixed search_path and a reviewed EXECUTE ACL.

## Next implementation step

The next safe artifact should be a single canonical SQL migration draft plus a pgTAP suite, authored only after the exact current constraints and the dashboard's required columns are mapped. No production migration should be executed until the user reviews and explicitly approves the exact change set.


## Teacher account rule update (2027-01-01)

The manager clarified that each teacher teaches exactly one subject. The development branch now aligns the public application form, Edge Function validation, account provisioning, manager review display, mapping SQL review, and pgTAP specification with this rule. A successful approval is designed to create one teacher row and one active account mapping only. The SQL review includes a preflight that aborts if existing production data contains more than one active mapping for an Auth user.

This is a development-branch change only. The live Edge Function and production database remain untouched. A student may still select several subjects and be assigned a different teacher for each subject. Teacher account reassignment/history remains unresolved and is not implemented.

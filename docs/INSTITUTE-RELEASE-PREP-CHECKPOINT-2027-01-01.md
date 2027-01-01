# Institute release preparation checkpoint — 2027-01-01

## Scope and safety
This branch is an isolated release-preparation branch created from `feature/future-generation-institute-private`.
No production Supabase schema, data, policies, RPCs, or application deployment were changed.
Production project reviewed: `zgaedqrrbneesvlsuylp`.

## Confirmed production blockers
- The production database does not currently contain the canonical `public.institute_memberships` table required by the planned student/teacher/guardian access model.
- No `public.institute_%` RPC functions were found in the production catalog during the read-only inspection.
- Existing institute pages are not a complete operational workflow; student/guardian interfaces and teacher operations still have placeholder or disconnected areas.
- Finance implementation remains review-stage code and must not be used for real collections or teacher payouts.
- The development branch and `main` are diverged (development branch was reported 495 commits ahead and 6 behind). Do not merge blindly.

## Source assembly defect
In `docs/sql/institute-group-assessments-v2-review.sql`, the transaction is rolled back before the final ACL statements:
```sql
ROLLBACK;
REVOKE ALL ON FUNCTION public.institute_list_manager_assessments_v2() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.institute_list_manager_assessments_v2() TO authenticated;
```
The ACL statements therefore target a function whose creation has already been rolled back in that review script. In a consolidated migration, create/replace the function and apply its intended grants/revokes within the same outer transaction, before COMMIT. Confirm the final signature and role access before applying.

## Required release work before production
1. Reconcile the authoritative schema and dependency order for memberships, student/teacher identity, academic groups, timetable, attendance, assessments, guardian links, notes, finance, and payout acknowledgement.
2. Rebuild a single deployable migration from reviewed source fragments. Do not concatenate review scripts; remove nested transaction wrappers and resolve all function dependencies and ACLs.
3. Validate the four-name student-name rule. The current requirement is exactly four names; inspect the PostgreSQL regex/escaping in the source migration and prove it with positive and negative test cases.
4. Add complete RLS and RPC authorization tests for manager, teacher, student, guardian, anonymous, and cross-user access. Teachers must not see guardian home addresses or unrelated private data; guardians must only see manager-verified linked children.
5. Resolve finance blockers before enabling real transactions:
   - idempotent concurrent receipt creation;
   - auditable FIFO credit allocation and reconciliation;
   - atomic audited receipt reversal, preserving signed historic teacher payouts and routing already-paid teacher share to manager-reviewed pending settlement (no automatic teacher deduction);
   - salary/expense category consistency;
   - reporting-view security and period semantics;
   - active teacher identity/membership checks for payout;
   - opening balances and academic-year/time-zone boundaries.
6. Test physical receipt and signed teacher-payout voucher printing on the actual printer.
7. Complete browser end-to-end tests against an isolated non-production Supabase project and reconcile test ledgers before any production release.

## Non-negotiable release gate
Do not run DDL or mutating SQL against production, do not deploy the branch, and do not merge to `main` until the migration has been reviewed, executed successfully in an isolated project, passed authorization and workflow tests, and the owner has explicitly approved production release.

## Current status
This file records the release-preparation findings only. It is not a migration, does not claim the system is ready, and does not authorize production changes.


## Follow-up source verification
- The four-name constraint expression in `institute-phase1-foundation-review.sql` is `regexp_split_to_array(btrim(student_name), E'\\\\s+')`. In PostgreSQL, the E-string reduces the doubled backslash to the regex whitespace token `\\s+`; the expression is syntactically consistent with splitting on whitespace. This is a static reading only: positive/negative cases and existing-data validation still must run in an isolated database before release.
- The assessment review file confirms the ACL ordering defect at its end: line 783 executes `ROLLBACK`, then lines 785–786 revoke/grant `institute_list_manager_assessments_v2()`. Those ACL statements must be moved into the migration transaction after the matching function definition. Do not execute this review file as a migration.
- The assessment file also explicitly models daily/monthly exams as paper-in-person by default and separates exam attendance from lesson attendance and score entry. Preserve this distinction in the production implementation.

## Branch activity
A dedicated branch `institute-release-prep-2027-01-01` was created from `feature/future-generation-institute-private`. This checkpoint was committed there. The source review branch and production remain unchanged.

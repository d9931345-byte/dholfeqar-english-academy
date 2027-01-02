# Live Institute Edge Function and registration schema reconciliation — 2027-01-03

## Scope and method

Read-only inspection of the live Supabase project `zgaedqrrbneesvlsuylp`:
- Edge Function inventory and deployed source for `institute-student-registration` and `institute-teacher-requests`.
- Verbose public table definitions for Institute registration, teacher, membership and subject tables.
- Live migration history.

No SQL writes, migrations, function deployments, Auth changes, or registration submissions were performed.

## Correction to earlier source-only inventory

The earlier branch-source review correctly found that the Git branch did not contain tracked source for these two Edge Functions. However, the live Supabase project currently has both functions deployed:
- `institute-student-registration`: ACTIVE, version 5, `verify_jwt=false`.
- `institute-teacher-requests`: ACTIVE, version 4, `verify_jwt=false`.

This means “not tracked in Git” must not be described as “not deployed live”. The live deployed source is currently not reconciled into the development branch. Preserve this distinction in future status reports.

## Student registration function: critical mismatch

The deployed public endpoint does insert a pending registration request, but its current contract conflicts with the agreed Institute requirements:

1. It hardcodes sample teacher names marked `(تجريبي)` in the Edge Function source.
2. It accepts only those sample names and requires `test_teacher === true` in every subject choice.
3. It requires at least four name parts (`parts.length < 4` is rejected), while the agreed Institute form permits two or more names.
4. It hardcodes `deposit_amount_iqd === 100000` before reading the live setting, so a legitimate manager-configured amount other than 100,000 is rejected.
5. It inserts `test_teacher:true` into each stored subject choice.
6. It marks payment status as `submitted` and records a submission timestamp for both cash and Mastercard paths. A cash choice is therefore represented as submitted before manager confirmation; verify the intended payment lifecycle before relying on this status.
7. It trusts the browser-provided payment method and transfer reference as a submitted claim (not proof of settlement). This is acceptable only if no membership or access is granted from that claim alone.
8. It uses a public endpoint with JWT verification disabled. This is expected for public intake only if all validation, rate limiting, origin handling, and data-minimization protections remain server-side.

The current branch form stops submission before calling the endpoint when at least one subject is selected, and it no longer displays teacher selectors. Therefore the endpoint's test-teacher payload contract does not match the current browser form. Do not remove the client stop or expose this endpoint until the contract is corrected and independently tested.

## Registration table mismatch

Live `public.institute_registration_requests` currently has:
- `academic_year` default `2026-2027`.
- A database check requiring at least four name parts.
- Subject choices stored as JSONB array.
- Status values `pending`, `accepted_pending_account`, `rejected`.
- Deposit amount default 100,000 and payment status values `awaiting_payment`, `submitted`, `confirmed`.

These database constraints independently reject the agreed two-name minimum and default the cohort to the stale academic year. A frontend-only change cannot fix this. Do not attempt an ad-hoc production alteration; plan a reviewed migration that preserves existing data and correctly defines the 2027 cohort semantics.

The live settings table contains a registration deposit setting. The endpoint's hardcoded 100,000 pre-check prevents the setting from being authoritative when it differs.

## Teacher request endpoint: positive findings and remaining checks

The live teacher endpoint:
- Authenticates manager requests using the bearer token and checks membership in `institute_admins`.
- Allows one selected subject per teacher application.
- Claims an application by changing `pending` to `provisioning` before provisioning, reducing duplicate approval races.
- Creates teacher account metadata with `account_type=institute_teacher` and `must_change_password=true` on approval.
- Returns a temporary password to the manager after successful provisioning and has a separate teacher password-change action.
- Preserves provisioned records if final approval state is uncertain, avoiding unsafe automatic deletion.

Still requires targeted review:
- Confirm all manager list/reject/approve paths have strict state-transition and affected-row checks.
- Verify username uniqueness under concurrent approvals is protected by the database unique constraint and that rollback/recovery cannot leave conflicting Auth or teacher records.
- Verify teacher password change enforces current password/session and appropriate strength policy, and that no other login path bypasses the forced-change state.
- Confirm all errors and logs avoid exposing credentials or personal data.
- `verify_jwt=false` means the function must continue to perform its own Auth validation for every protected action; do not rely on the gateway JWT setting.

## Live table snapshot relevant to this review

- `institute_teacher_applications`: one-subject cardinality is not enforced by the table itself; the endpoint currently enforces it. Status includes `provisioning`.
- `institute_teachers`: subject is a constrained single text value.
- `institute_teacher_accounts`: unique teacher_id mapping; user_id is not shown as unique in the table constraints.
- `institute_teacher_logins`: username is unique and constrained to lowercase English letters/digits/underscore, 4–24 characters.
- `institute_memberships`: supports student/teacher/guardian/employee and has application_id, teacher_id and approval metadata.
- `institute_subjects`: currently 14 rows (two stage rows per each of seven subject names); no row contents were read.

## Required next steps before activation

1. Keep the branch form's fail-closed stop in place.
2. Remove the fake teacher directory and test_teacher contract from the live student endpoint only through a reviewed deployment plan, after the real teacher-directory lookup and student teacher-preference model are specified.
3. Reconcile the two live Edge Function sources into the development branch as source snapshots or carefully ported tracked files, clearly marking deployed versions and hashes. Do not overwrite production from the branch.
4. Design a reviewed schema migration for 2027 cohort and two-or-more-name acceptance, including safe handling of any existing rows.
5. Confirm deposit setting behavior is fully dynamic and payment status semantics distinguish cash tender, transfer claim, and manager-confirmed receipt.
6. Run tests in an isolated environment, including valid two-name and compound names, changed deposit setting, fake teacher injection, duplicate subject, malformed JSON, rate limit, cash/card claims, and manager-only approval.
7. Only after all gates pass should the browser submission stop be removed.

## Safety conclusion

The live backend is further along than the tracked Git source suggested, but the student endpoint currently contains explicit test-teacher assumptions and conflicts with the agreed name/deposit requirements and live table constraints. Keep registration blocked. This review was read-only and did not change live services or data.

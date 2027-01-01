# Teacher application and approval acceptance plan

Status: review-only. Tests must run in a staging environment before production.

## Guest submission
1. A visitor can submit a valid name, Iraqi 11-digit mobile, exactly one supported subject, stage(s), and experience without an academy account.
2. The request is stored as pending; no Auth user, profile, teacher record, or teacher mapping is created.
3. Invalid phones, zero or multiple subjects, unknown subjects, unknown stages, excessive note length, and invalid experience are rejected server-side.
4. Submission rate limit fails closed if its backing table is unavailable.
5. Public callers cannot list, read, approve, reject, or provision applications.

## Manager review
1. Only the exact user present in institute_admins can list and review requests.
2. A non-manager, even an academy administrator without institute_admins membership, receives 403.
3. Rejection changes only a pending request and stores reviewer/time/note.
4. Two concurrent approvals cannot provision duplicate accounts; only one can claim pending -> provisioning.
5. Username collision is rejected before account creation.

## Teacher identity isolation
1. Provisioned Auth user receives server-controlled app_metadata.account_type=institute_teacher.
2. Auth trigger skips the student profiles insert only for that trusted app_metadata value.
3. Existing academy student signup still inserts a normal approved student profile and is unchanged.
4. Teacher account is stored in institute_teacher_accounts with a unique username and Auth user ID; no profiles row is created.
5. Teacher login resolves username only from institute_teacher_accounts and verifies active mapping + active institute_teachers record.
6. Teacher identity cannot start academy exams, submit academy quick-question points as an approved student, or access student-only lesson/progress/payment data.
7. Teacher A cannot read Teacher B's roster or private student/guardian data.
8. Failed provisioning deletes any partially created Auth user/teacher record and returns the application to pending. Retry is safe.
9. Temporary password is returned only once to the authenticated manager; it is never stored in the database or logs. Manager delivers it privately and requires immediate change. (A later secure invite/reset flow is preferable.)

## Release blockers
- Validate auth trigger migration against exact production function definition.
- Verify all academy RLS policies and RPCs with a real teacher Auth session.
- Verify service-role secret exists only in Edge Function secrets.
- Deploy the Edge Function and migration only after explicit approval.
- Do not merge or publish to main as part of this review.

## Automatic teacher membership provisioning (review-only)
- [ ] On manager approval, the Edge Function creates exactly one approved teacher membership for academic year 2026-2027 after creating the Auth user, teacher row, account mapping, and login row.
- [ ] The membership RPC rejects an invalid manager ID, mismatched user/teacher mapping, inactive teacher, or inactive mapping.
- [ ] Retrying after a successful membership insert returns the same membership ID and creates no duplicate.
- [ ] An existing membership with a different user, non-approved status, or missing approval metadata is rejected for manager reconciliation.
- [ ] The RPC is not executable by anon or authenticated clients; only service_role may invoke it.
- [ ] If membership creation or application finalization has an uncertain outcome, provisioned records are preserved and the application remains for manager reconciliation; no automatic destructive cleanup runs.
- [ ] If provisioning fails before membership creation and the outcome is certain, cleanup removes only records created by that attempt and returns the application to pending only when cleanup fully succeeds.
- [ ] Confirm the teacher roster RLS sees the approved teacher membership only for the matching academic year and teacher mapping.
- [ ] These are acceptance cases only; they have not been executed against an isolated Supabase database.

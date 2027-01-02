# Registration backend source inventory and assignment-path review — 2027-01-03

Status: branch-only static source review. No production SQL, Edge Function deployment, account creation, student data, merge or hosting deployment was performed.

## 1. Complete branch-tree inventory

The recursive Git tree for `institute-structure-2027` was read at commit `9e7bb0abcf4de8f754304de7fe6adb935b7d7730` and was not truncated.

- The only Edge Function directories present are `supabase/functions/student-auth` and `supabase/functions/send-push-notification`.
- There is no `supabase/functions/institute-student-registration` directory or source file, although `institute-register.html` POSTs to that endpoint.
- The tracked migration directory contains the Academy migrations and `20270102000100_institute_fixed_sections.sql`; no registration intake schema/RPC migration is present in this branch tree.
- The UI calls registration RPC names including `institute_get_registration_deposit_v1`, `institute_list_registration_requests_v1`, `institute_review_registration_request_v1`, `institute_confirm_registration_deposit_v1`, `institute_link_accepted_registration_to_existing_student_v1`, `institute_delete_registration_request_v1`, and `institute_manager_set_registration_deposit_v1`. Their authoritative SQL definitions are not present in the reviewed branch tree. A client-side call is not evidence that a matching deployed function exists or is secure.

This is now an exact branch-tree finding, rather than a conclusion drawn from default-branch code search.

## 2. Existing student-auth function is not an Institute registration substitute

The tracked `supabase/functions/student-auth/index.ts` is an Academy student authentication endpoint. Its `register` and `register_email` actions create Auth users and update their profiles to `approval_status: approved`. They also require at least four name tokens and accept Academy grade labels. This behavior conflicts with the Institute's application-first, manager-personal-approval, new-2027-cohort workflow and the agreed two-or-more-name rule.

Do not route Institute applicants through these public actions or weaken them as a shortcut. A separate Institute provisioning operation must verify a manager-approved intake request, verified payment state according to the agreed policy, 2027 cohort, duplicate identity safeguards and idempotency before creating or linking any Auth identity. It must not auto-approve a new Institute applicant or silently bind an existing Academy account by matching name/phone alone.

## 3. Fixed-section assignment SQL review

The migration `supabase/migrations/20270102000100_institute_fixed_sections.sql` defines:

- `institute_assign_student_subjects_v1`: requires an authenticated Institute manager, an approved student membership, an approved linked application, a JSON array of 1–7 assignments, no duplicate subject IDs, and an active stage-compatible subject selected by the application. Each selected subject must appear once. A teacher must be active, assigned to the matching subject, and have an active approved teacher membership for the student's academic year.
- Reassignment closes existing active assignment rows by setting `valid_to` and `status='completed'`, then inserts new rows. This preserves prior assignment rows rather than overwriting them.
- `institute_get_teacher_dashboard_v1`: resolves an active teacher account for the caller and returns students only where the membership is approved and a current active assignment row points to that teacher.

Positive static observations:
- Manager authority is checked inside the assignment SECURITY DEFINER function, not merely in the UI.
- Student assignment is restricted to subjects selected in the linked approved application.
- Teacher/subject match and approved same-year teacher membership are checked.
- Teacher roster query is filtered by current active assignment and approved student membership.

Remaining validation:
- Inspect the base table constraints, RLS, function owner, grants, all overloads, and exact live catalog definitions before treating these functions as deployed or safe in production.
- Add explicit, friendly validation for malformed/missing UUID values in assignment JSON; current casts can raise low-level PostgreSQL errors.
- Confirm the six-section/cohort constraints are enforced by authoritative membership/application schema, not only by client fields.
- Verify that all paths that create or approve a membership call the assignment workflow in the required order and cannot expose paid content before manager approval.
- Confirm the teacher account's active approved membership and year are checked at dashboard entry as well as at assignment time; currently the dashboard's initial account lookup checks active account and teacher flags, while its roster query checks approved student memberships and active assignment rows.
- Confirm uniqueness/overlap constraints prevent two current active assignments for the same membership/subject and that historical rows are immutable to non-manager roles.

## 4. Required safe implementation sequence

1. Define and review the canonical intake tables, status transitions, unique/duplicate rules, audit columns and manager-only RPC contracts.
2. Implement a separate `institute-student-registration` Edge Function that validates all input server-side, rate-limits submissions, normalizes Iraqi phone digits, accepts two or more name tokens, restricts the 2027 cohort and fixed six sections, and persists an application only. Do not create an Auth user here.
3. Provide a secured authoritative teacher directory grouped by subject. The applicant may express a teacher preference only when the directory confirms an active teacher for that subject; preference remains non-binding.
4. Implement manager review and payment confirmation against the exact request snapshot and configured amount. Mastercard transfer reference is evidence to review, not proof of settlement. Do not hard-code an unverified card destination.
5. Implement idempotent manager-authorized provisioning for a new Institute identity or a separately verified account-link path. Keep existing Academy identities isolated unless explicitly verified and approved.
6. Create the 2027 approved membership only after required manager approval and payment conditions; then call the assignment RPC with the manager's final subject/teacher decisions.
7. Expose teacher roster only through active assignment rows and retain historical assignment, fee, attendance and grade references.
8. Test one fixed section at a time in an isolated environment; after each section, delete only that section's test records while retaining manager and base configuration. Never seed fake teachers or real-looking payments in production.

## 5. Acceptance gate

The public form remains intentionally non-operational until the missing backend and RPC contracts are implemented and reviewed. Do not remove the current submission stop simply to make the button appear to work. No production SQL or account operations are authorized by this review.

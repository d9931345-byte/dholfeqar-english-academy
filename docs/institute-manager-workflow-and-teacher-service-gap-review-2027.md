# Institute manager workflow and missing teacher-service review — 2027-01-03

Status: static review of feature-branch UI and tracked backend tree only. No live Supabase catalog, production data, accounts, SQL execution, merge or deployment was changed.

## 1. Teacher application service is another unresolved backend dependency

The manager UI's `institute.js` calls `/functions/v1/institute-teacher-requests` for list, approve and reject actions. The recursive feature-branch tree contains no `supabase/functions/institute-teacher-requests` directory or source. Therefore the visible teacher-application workflow cannot be certified operational from this branch.

The UI's approve action expects the service to return a teacher username and temporary password. That is a sensitive account-provisioning response. Before implementation, require:
- authenticated caller resolved server-side from the bearer token;
- explicit manager-role authorization on every action, not just CORS or a hidden UI;
- strict action allowlist and request validation;
- one-subject-only enforcement (each teacher teaches exactly one subject; multiple teachers may share that subject);
- idempotent approval and concurrency protection so double-click/retry cannot create duplicate Auth users or teacher links;
- secure temporary-password generation and one-time disclosure only to the manager; no password logging or persistence in plaintext;
- forced password change on first login, with teacher dashboard access denied until account mapping, teacher activation and approved membership are all valid;
- rejection and manager notes recorded with immutable audit history;
- rate limiting and safe error responses.

Do not create a substitute endpoint until the actual teacher application table, account mapping schema, role policy and lifecycle are known.

## 2. Manager registration queue: unsafe or misleading UI behavior

Static inspection of `institute.js` found:
- Accepted applications are linked only through an existing-student-account action, and its confirmation hardcodes academic year `2026-2027`; it does not implement the agreed new-2027-account provisioning flow.
- Deposit confirmation prompt hardcodes 100,000 IQD even though the manager can configure the deposit amount and each request displays its own `deposit_amount_iqd`. The confirmation should show the exact amount and method from the selected request, while the server validates the stored request snapshot and manager authority.
- The queue exposes a permanent delete action for every intake status. This is incompatible with preserving audit evidence after rejection, payment submission/confirmation, acceptance or account linkage. Replace with audited withdrawal/cancellation; reserve hard deletion for tightly constrained unsubmitted invalid records under a documented retention policy.
- The manager student list directly selects `institute_memberships`, `institute_teachers`, `institute_subjects`, and `institute_student_subjects`. These reads require verified manager-only RLS or bounded manager RPCs. The UI alone does not establish that boundary.
- Teacher choices in the assignment UI are sourced from active teacher rows, but the client-side query does not itself prove an approved teacher account membership. The assignment SECURITY DEFINER RPC does validate the teacher's active approved membership for the student's academic year; preserve that server-side check.
- The manager UI's preliminary acceptance and deposit confirmation are separate actions. The final account/membership provisioning transition must explicitly enforce the agreed ordering and idempotency; the order must not be inferred from which buttons appear.

## 3. Student/teacher/parent portal status

- `institute-student.html` and `institute-parent.html` are static placeholder pages. They explicitly state that login/data access is not enabled and render no personal records.
- `institute-teacher.html` has a real client login and calls `institute_get_teacher_dashboard_v1`. The dashboard function exists in the tracked fixed-section migration, but live deployment and effective ACL/RLS are unverified.
- Parent identity-link schema, guardian verification, and a parent-only child-scoped read RPC are not established by the reviewed branch files. Do not enable parent access until every query is scoped to verified links and the authenticated guardian.

## 4. Next implementation gates

1. Establish the canonical schema and SQL contracts for both student and teacher intake.
2. Implement dedicated, manager-authorized Edge Functions for both application workflows, with idempotency and audit trails.
3. Implement manager-only account provisioning, first-login password reset, and verified teacher/student membership linking.
4. Replace permanent deletion with audited cancellation and correct the hardcoded deposit/year messaging.
5. Verify RLS/ACL and every SECURITY DEFINER function in the live catalog using a read-only preflight before any migration is considered.
6. Add parent-child verified-link schema and scoped read models before activating the parent portal.
7. Test isolated role scenarios in a separate environment; do not use real student accounts or create permanent test records.

No public registration, teacher account provisioning, parent access, production SQL, real data or deployment was enabled by this review.

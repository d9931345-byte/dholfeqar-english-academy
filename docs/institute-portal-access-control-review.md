# Institute portal identity and access-control plan

Status: REVIEW ONLY. This document does not change the production database.

## Production facts verified on 2027-01-01

- `public.institute_admins` exists, has RLS enabled, and contains the initial institute manager.
- `public.institute_applications` exists and has RLS enabled.
- `public.institute_teachers` exists and has RLS enabled, but currently has no `auth.users` account mapping column/table.
- The following proposed academic tables are not present in production: `institute_memberships`, `institute_subjects`, `institute_classes`, `institute_class_assignments`, `institute_student_subjects`.
- There is no guardian-account relationship table in production.
- `profiles.role` belongs to the academy and must not be used to authorize institute access.

## Required identity model

1. A platform login identifies an Auth user only. It does not itself grant institute membership.
2. A student portal session must be backed by an approved row in `institute_memberships` where `user_id = auth.uid()` and membership status is `approved`.
3. A teacher portal session must be backed by an explicit manager-created mapping from `auth.uid()` to one active `institute_teachers` row. A teacher name or phone match is not sufficient.
4. A guardian portal session must be backed by an explicit manager-verified link to a student membership. A matching phone number or guardian name in an application is not sufficient.
5. A manager remains authorized only through `public.is_institute_admin()`. Do not use `profiles.role`.
6. The browser must use `auth.getUser()` to verify the current authenticated user for client-side routing. This is only a user-experience gate; RLS remains the actual data boundary.

## Proposed additions for a later reviewed migration

### Teacher account mapping

`institute_teacher_accounts`
- `id` UUID primary key.
- `teacher_id` references `institute_teachers(id)`.
- `user_id` references `auth.users(id)`.
- `is_active`, `created_at`, `created_by`.
- Unique active mapping per teacher and per user.
- Manager-only insert/update; mapped teacher can read only their own mapping.
- No teacher can self-assign an existing teacher record.

### Guardian links

`institute_guardian_links`
- `id` UUID primary key.
- `membership_id` references `institute_memberships(id)`.
- `guardian_user_id` references `auth.users(id)`.
- `relationship_label` (optional, manager-reviewed).
- `status` in `pending`, `verified`, `revoked`.
- `verified_by`, `verified_at`, `created_at`.
- Unique verified link per guardian/student pair.
- Only managers can create, verify, revoke, or change links.
- A guardian can read only their own verified links. They cannot add a link by editing their profile or application data.

## Row-level access matrix

| Resource | Manager | Student | Assigned teacher | Verified guardian |
|---|---|---|---|---|
| Own membership | All | Own approved membership | Only memberships with a current teaching assignment | Only linked child membership |
| Student profile/application details | All institute records as needed | Own limited record | Only assigned students, minimum required fields | Only verified linked child |
| Class assignments | All | Own current/history | Only students they teach | Linked child only |
| Attendance and grades | All | Own read; teacher writes | Assigned students only | Linked child read-only |
| Teacher notes | All | Own notes visible to student | Notes authored by self for assigned students | Linked child read-only |
| Fees, receipts, payments | All | Own read-only | No access to student/parent finance unless explicitly required | Linked child read-only |
| Teacher payroll / institute expenses | All | None | Own settlement summary only | None |

All policies must use `TO authenticated` plus ownership/relationship predicates. Authentication alone is not authorization.

## Important implementation constraints

- Do not grant students or guardians direct INSERT/UPDATE access to membership, teacher assignment, guardian-link, attendance, grades, financial ledgers, or receipts.
- Use manager-authorized, transactional RPCs for approval, teacher allocation, class assignment, and guardian verification. Review each function's privileges and avoid `SECURITY DEFINER` unless a narrowly justified design is independently audited.
- Do not use `raw_user_meta_data` / `user_metadata` for roles or authorization; users can edit it.
- Do not expose service-role or secret keys in browser code.
- Any view exposed through the Data API must be checked for RLS behavior; use `security_invoker = true` where supported.
- Do not show academy courses, enrollments, grades, or payments in institute dashboards.
- Do not enable guardian access based solely on the guardian phone number supplied in a student application.
- The student and parent HTML pages are visual prototypes only until these relationships and policies exist.

## Release gates

1. Review and approve the academic membership schema.
2. Add teacher-account and guardian-link tables with RLS and grants.
3. Add least-privilege student/teacher/guardian read policies for each resource.
4. Implement verified manager workflows for teacher linking and guardian linking.
5. Test with separate test identities: unrelated user, student A, student B, teacher A, teacher B, guardian A, guardian B, manager.
6. Verify cross-student and cross-teacher access is denied for every relevant table/view/RPC.
7. Only then wire the student and guardian dashboards to live queries.
8. Production migration and deployment require explicit approval.

## Supabase documentation consulted

- Auth `getUser()`: https://supabase.com/docs/reference/javascript/auth-getuser
- User management and the warning against authorizing from editable user metadata: https://supabase.com/docs/guides/auth/managing-user-data
- RLS ownership policies: https://supabase.com/docs/guides/database/postgres/row-level-security


## Teacher identity must not inherit academy student access

A teacher account must be a dedicated Auth identity, not a student's existing account reused for convenience. The current teacher login flow intentionally avoids changing `profiles.role`, because that constraint belongs to the academy and only allows its existing values. However, a teacher identity that also has `profiles.role = 'student'` may still satisfy academy policies that check student role and approval. A teacher mapping alone does not automatically revoke those academy permissions.

Before enabling any real teacher account, audit every academy RLS policy and RPC that authorizes through `profiles.role = 'student'`, `approval_status`, active enrollments, or ownership. Verify the dedicated teacher identity has no academy enrollment and cannot access academy-only student content, exams, grades, payments, or other student records. Do not change academy policies as part of the institute migration without a separate impact review and explicit approval.

If a dedicated teacher account still receives academy student access because of broad policies, stop the rollout and design an explicit cross-system exclusion or separate teacher identity mechanism. Do not solve this by changing `profiles.role` to `admin`, weakening RLS, or silently converting an existing student's account.

Acceptance tests:
1. A dedicated teacher Auth user can enter the institute teacher portal only with an active manager-created teacher mapping.
2. The same teacher identity cannot read academy student-only courses, lessons, exam records, grades, or payment records unless separately and intentionally enrolled as an academy student.
3. A normal academy student cannot enter the teacher portal without an active teacher mapping.
4. Disabling the teacher mapping immediately blocks teacher roster and assignment reads, including an already signed-in session.
5. No existing student account is converted or deprived of access by the institute rollout.


## Production academy RLS audit — read-only inspection (2027-01-01)

The following findings were obtained from read-only catalog queries against the production project. No policy, grant, function, row, or schema was changed.

### Confirmed protections

- RLS is enabled on the inspected academy tables, including profiles, courses, enrollments, lessons, academy materials, exams, exam questions/attempts/responses/archive, payment requests, quick questions/votes/scores, lesson progress, active sessions, notifications, push subscriptions, activity log, and payment settings.
- profiles has a self-read policy and an admin-management policy; no ordinary self-update policy was present in the inspected policy list.
- enrollments self-read is constrained by student_id = auth.uid(); management is admin-only.
- lessons student reads require a matching approved profiles row with role = 'student', an active enrollment for the lesson course, and a matching active session id.
- Exam attempts are scoped to the owning student_id for reads; response reads are scoped through the owning attempt. Archived grades are scoped to the owning student or academy admin.
- Payment-request reads are scoped to the owner or academy admin. Student inserts must use their own student_id and status = 'pending'.
- Push subscriptions, notifications, and lesson progress use user/owner predicates for the inspected user operations.

### Findings that matter to institute teacher identities

1. **Academy materials are intentionally public at the table-policy layer.** academy_materials has a SELECT policy for anon and authenticated with USING (true), and anon has SELECT grant. Therefore a teacher identity cannot be promised zero access to academy materials through this table. This may be intentional public content, but it is not protected as student-only content.
2. **Published courses and published quick questions are public.** courses has a public SELECT policy for published rows; quick_questions has an anon/authenticated SELECT policy for published rows. These are public-content paths, not teacher-specific privilege escalation.
3. **Some SECURITY DEFINER RPCs authorize by academy student profile attributes, not by institute teacher mapping.** The inspected start_academy_exam(uuid) checks profiles.role = 'student', approval_status = 'approved', and matching grade level, but does not exclude a user who is also mapped as an institute teacher. submit_quick_question_answer(...) similarly treats an authenticated user as an academy student for score awarding when the profile is student + approved. If a teacher account is created with those profile attributes, it may receive academy student functionality through these RPCs.
4. **Payment-request INSERT policy checks ownership and pending status, but not student role/approval.** A signed-in identity can attempt to create a pending request with its own UUID as student_id; the current policy does not itself establish academy student eligibility. This is an existing academy behavior and must not be changed as part of the institute work without separate approval.
5. **SECURITY DEFINER functions exist in the academy.** The audit surfaced privileged routines for notifications, payment review, exam start/draft/submit, and quick-question submission. Each must be reviewed by its own authorization logic and EXECUTE grants; RLS on the underlying tables alone is not sufficient to characterize these RPCs.

### Safe conclusion and rollout gate

- The inspected policies do not show broad cross-user SELECT access for enrollments, lesson progress, exam attempts, responses, archived grades, payment-request reads, or notifications.
- It is not accurate to claim that a teacher identity will have no academy access. Public materials, published courses, and published quick questions remain accessible by design.
- More importantly, any teacher Auth identity whose profiles row is role = 'student' and approval_status = 'approved' may pass student checks in exam and quick-question RPCs. Do not create or approve teacher profiles with those attributes until a separate, explicit identity-exclusion design is reviewed.
- No academy policy or RPC was changed. Do not add an institute-teacher exclusion to academy policies without impact analysis and explicit approval, because it could affect existing academy students and live exam workflows.

### Remaining verification

- Inspect EXECUTE grants for each SECURITY DEFINER function and inspect all relevant function definitions, especially is_admin(), exam RPCs, quick-question RPCs, and notification/payment routines.
- Inspect table-level grants and policies for any omitted academy tables and verify exposed views/materialized views and storage policies separately.
- Add executable allow/deny tests using separate test identities before any teacher account is activated.


### Follow-up: privileged RPC definitions and EXECUTE grants

A second read-only catalog query inspected selected function bodies and ACLs:

- is_admin() is SECURITY DEFINER, but its body only checks the caller's own profiles row for role = 'admin'. EXECUTE is granted to authenticated; this is consistent with the current academy admin check and does not grant admin status to an institute manager unless that identity also has academy admin role.
- start_academy_exam(uuid), save_academy_exam_draft(uuid,jsonb), and submit_academy_exam(uuid,jsonb) are SECURITY DEFINER and executable by authenticated. start_academy_exam performs the student + approved + matching-stage checks before creating an attempt. Draft and submit functions then bind the attempt to auth.uid() and require an in-progress attempt. The main remaining identity risk is therefore the start function's profile check, not arbitrary attempt-id access.
- review_payment_request(uuid,text) is SECURITY DEFINER and executable by authenticated, but explicitly calls is_admin() before processing. The caller must be an academy admin.
- submit_quick_question_answer(...) is SECURITY DEFINER and executable by anon and authenticated (as well as owner). It is intentionally a public participation endpoint; authenticated users with student + approved profiles can additionally receive points. A teacher profile with those attributes could therefore accumulate academy student points.
- The trigger notification helper routines inspected have EXECUTE restricted to postgres, not authenticated. They are trigger-side helpers rather than public RPC entry points.

This follow-up strengthens the recommendation: keep teacher profiles out of the approved academy-student state unless a teacher is intentionally also an academy student and that dual access is explicitly authorized. No production change was made.

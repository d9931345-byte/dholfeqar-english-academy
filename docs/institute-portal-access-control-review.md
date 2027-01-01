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

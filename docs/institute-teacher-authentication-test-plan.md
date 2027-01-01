# Institute teacher authentication test plan

Status: REVIEW ONLY — source change committed to the development branch; not deployed.

## Change under review

The shared `student-auth` Edge Function now has a separate `teacher_login` action, while the existing `login` action for students remains unchanged:

- Teacher login uses a username and password, then checks an explicit active row in `public.institute_teacher_accounts` joined to an active `public.institute_teachers` record.
- The mapping—not `profiles.role`—is the teacher-portal authorization source. This deliberately avoids changing the existing `profiles.role` constraint or academy roles.
- Teacher login does not call `syncStudentActiveSession`; the single-device student session policy remains student-only.
- The existing student `login` action and its active-session synchronization are unchanged.
- Missing/unavailable teacher mapping schema returns a clear service-unavailable response rather than granting access.
- No service-role key is exposed to the browser; the mapping lookup is server-side.
- The teacher portal now calls `action: 'teacher_login'`.

## Preconditions before deployment

1. Review and approve the teacher identity mapping SQL.
2. Apply the mapping table, foreign key, unique active indexes, RLS and grants through the approved database change process.
3. Confirm the teacher has a platform username and that the Auth UUID mapping belongs to the correct teacher record. No change to `profiles.role` is required.
4. Verify the Edge Function environment secrets are present and the function's `verify_jwt` setting remains enabled.
5. Confirm the manager can link/unlink accounts under RLS, while teachers cannot create or change mappings.

## Required acceptance tests

1. Active mapped teacher signs in using username and password: returns a valid session.
2. Teacher login is username-based; the teacher portal does not accept email login in this flow.
3. Teacher with correct credentials but no mapping: denied.
4. Teacher mapped to an inactive teacher record: denied.
5. Teacher with inactive mapping: denied.
6. Teacher with wrong password: denied with generic credential error.
7. Student login continues to succeed and still updates `student_active_sessions`.
8. Student login with no active enrollment preserves the existing student-session behavior.
9. A teacher login does not insert, update, or delete `student_active_sessions`.
10. If the teacher mapping table is absent or inaccessible, teacher login fails closed with a service-unavailable response.
11. A manager, parent, student, or unrelated account without an active teacher mapping cannot use this login action as a teacher.
12. Rate limiting and origin checks continue to apply to both student and teacher login.

## Release boundary

No Edge Function deployment, production SQL execution, merge to `main`, or production website deployment was performed. Live authentication and RLS tests remain outstanding.

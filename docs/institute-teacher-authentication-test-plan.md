# Institute teacher authentication test plan

Status: REVIEW ONLY — source change committed to the development branch; not deployed.

## Change under review

The shared `student-auth` Edge Function now distinguishes student and teacher login after credential verification:

- Username lookup accepts only `profiles.role = 'student'` or `profiles.role = 'teacher'`.
- A teacher account must have an active row in `public.institute_teacher_accounts` joined to an active `public.institute_teachers` record.
- Teacher login does not call `syncStudentActiveSession`; the single-device student session policy remains student-only.
- Student login continues to use the existing active-session synchronization.
- Missing/unavailable teacher mapping schema returns a clear service-unavailable response rather than granting access.
- Other roles are rejected by this login action.
- No service-role key is exposed to the browser; the mapping lookup is server-side.

## Preconditions before deployment

1. Review and approve the teacher identity mapping SQL.
2. Apply the mapping table, foreign key, unique active indexes, RLS and grants through the approved database change process.
3. Confirm the teacher's platform profile has the expected `role = 'teacher'` and that the Auth UUID mapping belongs to that teacher.
4. Verify the Edge Function environment secrets are present and the function's `verify_jwt` setting remains enabled.
5. Confirm the manager can link/unlink accounts under RLS, while teachers cannot create or change mappings.

## Required acceptance tests

1. Active mapped teacher signs in using username and password: returns a valid session.
2. Active mapped teacher signs in using email and password: returns a valid session.
3. Teacher with correct credentials but no mapping: denied.
4. Teacher mapped to an inactive teacher record: denied.
5. Teacher with inactive mapping: denied.
6. Teacher with wrong password: denied with generic credential error.
7. Student login continues to succeed and still updates `student_active_sessions`.
8. Student login with no active enrollment preserves the existing student-session behavior.
9. A teacher login does not insert, update, or delete `student_active_sessions`.
10. If the teacher mapping table is absent or inaccessible, teacher login fails closed with a service-unavailable response.
11. Manager, parent, and unrelated roles cannot use this login action as a teacher.
12. Rate limiting and origin checks continue to apply to both student and teacher login.

## Release boundary

No Edge Function deployment, production SQL execution, merge to `main`, or production website deployment was performed. Live authentication and RLS tests remain outstanding.

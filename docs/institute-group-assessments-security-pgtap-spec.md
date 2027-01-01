# Institute group assessments and results — pgTAP test specification

Status: test specification only. No database test has been executed. Run only after the complete review schema has been installed in a disposable/isolated Supabase project with synthetic Auth users and synthetic Institute records. Never run against production.

## Test fixture contract

Create synthetic identities for:
- Institute manager.
- Teacher A (active account and active teacher record).
- Teacher B (active account and active teacher record).
- Student 1 and Student 2 with approved memberships in the same academic year and class.
- Guardian 1 verified for Student 1 only.
- Unrelated student, unrelated guardian, and ordinary authenticated user.

Create one active class assignment and subject-teacher assignment per student for Teacher A. Create a second subject assignment for Teacher B only where a transfer test requires it. Use unique UUIDs and roll back all fixture data. Set the JWT subject with the supported Supabase test harness before each role-specific RPC call.

## A. Assessment lifecycle and roster snapshot

1. Unauthenticated caller cannot create, publish, close, cancel, or mutate an assessment.
2. Teacher A can create an assessment only for an active class, active subject, matching active teacher record, and matching academic year.
3. Teacher B cannot create or edit an assessment owned by Teacher A.
4. Reject empty/oversized title, unsupported assessment type, null/invalid date, non-positive maximum score, unsupported mode, and oversized room label/instructions.
5. Publishing a draft with no eligible students fails and leaves it draft.
6. Publishing with eligible students creates exactly one frozen roster row, one unmarked exam-attendance row, and one pending result row per eligible student.
7. A repeated publish attempt fails safely; it does not duplicate roster, attendance, or result rows.
8. Changing current class/subject assignments after publication does not alter the frozen roster.
9. Draft assessment is not returned by manager, teacher, student, or guardian published-assessment readers.

## B. Teacher-of-record and transfer security

1. Teacher A can read and grade the published assessment assigned to Teacher A.
2. Reassign Student 1 from Teacher A to Teacher B after publication. Teacher A retains access to the historical assessment and frozen roster while Teacher A's account and teacher record remain active.
3. Teacher B cannot read, grade, mark attendance, close, or audit Teacher A's historical assessment merely because Student 1 is now assigned to Teacher B.
4. A new assessment owned by Teacher B uses the current Teacher B assignment and does not inherit Teacher A's historical roster.
5. Deactivating Teacher A's account or teacher record revokes Teacher A's RPC access.
6. The manager retains historical read and audited correction authority after the teacher is deactivated.
7. A teacher cannot pass another teacher's ID as a client-supplied substitute for their own authorization.

## C. Result validation, corrections, and audit

1. A teacher can enter a graded score only from zero through the assessment maximum, inclusive.
2. Reject null, negative, or above-maximum scores for graded results.
3. Absent and excused results cannot contain a score.
4. A first result entry records the authenticated actor as grader and creates one audit event.
5. Changing a non-pending result without a non-empty reason fails.
6. A valid correction records old/new status and score, authenticated actor, reason, and timestamp atomically with the result update.
7. A failed correction leaves both result and audit unchanged.
8. A teacher cannot change results after the assessment is closed; the manager can make a reasoned, audited correction.
9. A result row outside the frozen roster cannot be inserted or changed through the RPC.
10. Direct table writes by anon/authenticated clients are denied.

## D. Exam attendance

1. Exam attendance is independent of lesson attendance and result status.
2. Only the assessment's teacher-of-record or manager can mark attendance.
3. Reject unsupported attendance status and oversized note.
4. Every attendance change creates an audit event with actor and timestamp.
5. A correction requires a reason; after assessment closure only manager can correct.
6. Changing attendance does not silently change result status or score.

## E. Student, guardian, teacher, and manager privacy

1. Student 1 sees only their own published/closed assessment results, never Student 2's.
2. Guardian 1 sees Student 1 only while the verified link is active; cannot see Student 2.
3. Revoking the guardian link removes access immediately.
4. Private teacher feedback is hidden from student and guardian readers.
5. Feedback marked student_and_guardian is visible only to the student and currently verified guardian.
6. Teacher A sees only assessments and frozen rosters belonging to Teacher A; Teacher B cannot read Teacher A's records.
7. Manager can read all assessment results and bounded audit history.
8. Unrelated authenticated users and anon cannot read results, attendance, roster, or audit rows.
9. No assessment/result reader returns guardian phone, home address, student phone, or financial data.
10. Guardian child-list reader returns only currently verified linked children and no contact/finance details.

## F. RPC and database hardening

For every SECURITY DEFINER RPC in the group assessment SQL:
- Assert a fixed, empty search_path.
- Assert explicit auth.uid() presence and role/ownership checks.
- Assert EXECUTE is revoked from PUBLIC and anon.
- Assert authenticated EXECUTE is granted only where intended.
- Assert internal helper functions are not directly executable by authenticated or anon.
- Assert base tables have RLS enabled and no direct authenticated write grants.
- Assert reader return columns are minimal and bounded (including audit limit).
- Assert every authorization failure returns SQLSTATE 42501 where appropriate.

## Required pgTAP execution evidence

Record the isolated project identifier, schema/migration revision, test command, pgTAP version, test count, pass/fail count, and output artifact. A static SQL/source review is not a test pass.

## Release gate

Do not mark the assessment feature production-ready until all applicable cases pass in isolation, the combined migration is reconciled against the actual dependency order, and the exact migration has been reviewed and explicitly approved by the project owner. No production DDL or deployment is authorized by this document.


## Additional teacher-membership authorization cases

- An active teacher-account mapping and active teacher record are insufficient when the canonical teacher membership is pending, suspended, archived, or belongs to another Auth user.
- Verify gradebook reads, grading, exam-attendance marking, and assessment lifecycle operations fail for a teacher whose canonical membership is not approved.
- Verify the manager remains able to review and administer historical assessments under the manager authorization path.

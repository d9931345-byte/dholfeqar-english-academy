# Paper exam gradebook — isolated test plan

Status: test specification only. No database tests have been executed.

## Core workflow
1. Manager assigns students to a class and one teacher per subject.
2. Assigned teacher creates a daily or monthly paper exam for that class and subject. Delivery defaults to `paper_in_person`.
3. Teacher publishes the exam; the eligible student list is frozen.
4. Teacher marks exam-sitting attendance separately from lesson attendance.
5. Teacher corrects the physical papers and enters each score in the gradebook.
6. Student sees only their own published result. A verified guardian sees only linked children's results.
7. Teacher corrections require a reason and append an audit event. Manager can review the audit and make an authorized correction.

## Role and isolation cases
- Teacher A can create, publish, read, and grade only Teacher A's assigned class/subject assessments.
- Teacher A cannot read Teacher B's assessment, roster, scores, attendance, or audit by changing an assessment UUID.
- Manager can read all assessments/results and the bounded audit for one assessment.
- Student A sees only Student A's published results; Student B's result never appears in Student A's response.
- A guardian sees results only for currently verified linked children; revoking a link removes access immediately.
- Anonymous, pending, suspended, archived, unrelated teachers, and unverified guardians receive no private result data.

## Grade correctness
- Daily and monthly exam types are accepted; unsupported types are rejected.
- Scores from 0 through max_score are accepted, including zero.
- Negative scores, scores above max_score, and nonnumeric values are rejected.
- A graded result must have a score, grader, and graded timestamp.
- Absent/excused result states have no score; exam attendance remains a separate field.
- An absent attendance mark does not automatically write a zero score or change result_status.
- A paper grade is entered manually after marking; no online test engine or automatic grading is assumed.
- Re-entering an existing result requires a reason; old/new status and score are retained in the audit.
- Closed assessments are read-only to teachers; manager correction is reasoned and audited.

## Attendance correctness
- Publication creates one unmarked attendance row for each frozen roster member.
- Only the assigned teacher or manager can mark present/absent/excused.
- Changing an existing attendance mark requires a reason and appends an audit event.
- Attendance cannot be changed by a student or guardian.
- Exam attendance does not read from or write to lesson attendance.

## Concurrency and lifecycle
- Concurrent publication produces one frozen roster, one result row, and one attendance row per eligible student.
- Concurrent grade corrections serialize and preserve every accepted change in audit.
- Draft edits do not change a published roster.
- Cancellation retains roster, attendance, results, and audit for manager review.
- Student transfers after publication do not rewrite the frozen roster or silently transfer teacher-of-record authority.
- If a student's subject teacher is reassigned after publication, the original assessment teacher remains the teacher of record for that assessment; the newly assigned teacher cannot read or grade it by virtue of the new assignment.
- The original teacher retains access only while their teacher account and teacher record remain active; deactivation revokes teacher RPC access, while manager access and historical audit remain available.
- Manager can inspect and correct historical assessments after teacher deactivation, with reasoned audit records.

## Release blockers
- Add guardian result reader with live verified-link checks.
- Add manager-wide result list and student/guardian UI integrations.
- Build teacher gradebook UI with bulk roster display, per-student score input, save feedback, and correction reason.
- Verify teacher-of-record behavior: reassignment preserves the original teacher's authority for the published assessment; a new teacher receives no historical access; deactivation revokes teacher access; manager retains audited oversight.
- Run the full suite with synthetic manager, Teacher A/B, Student A/B, Guardian A/B, and anonymous identities in an isolated database.
- Inspect function owners, EXECUTE ACLs, RLS bypass, Data API grants, and Supabase security/performance advisors.
- Do not apply to production, merge, or deploy without explicit approval of the exact reviewed migration.

## Additional v2 reader and privacy cases

- A guardian with a current verified link can read only that linked student's published/closed assessment results.
- Pending, rejected, revoked, or expired guardian links return an authorization error; a link for another student never exposes results.
- Guardian and student readers both hide feedback marked `private`; feedback marked `student_and_guardian` is visible.
- Manager reader returns the frozen roster and result/attendance fields for the selected assessment only; non-manager calls fail.
- Teacher gradebook reader returns only the assessment's recorded teacher scope; a manager may inspect through the manager reader.
- Teacher account/teacher-record deactivation revokes teacher RPC access, while the assessment's teacher_id and frozen roster remain unchanged for historical ownership and manager review.
- Publishing seeds one unmarked exam-attendance row and one pending result row per frozen roster member; repeated or concurrent publish attempts cannot duplicate rows.
- Verify every new SECURITY DEFINER reader has fixed search_path, explicit auth checks, and execute ACLs restricted to authenticated callers; direct table access remains revoked.

## Guardian portal integration checks

- The parent portal requires an authenticated session and calls only the verified-children RPC; it must not query guardian-link or application tables directly.
- The verified-children RPC returns only children linked to the caller's approved guardian membership, with current verified links and approved student memberships in the same academic year.
- No pending, rejected, revoked, expired, or cross-year link appears in the parent list.
- Selecting a child calls the guardian result RPC; tampering with the membership UUID must return authorization failure for an unlinked student.
- Private teacher feedback remains hidden from guardians even if the client requests the result RPC directly.
- Parent portal shows no synthetic student or result data when there is no verified link or the RPC is unavailable.

## Manager assessment panel integration checks

- The manager panel lists only published/closed assessments through the manager-only assessment-list RPC.
- Non-manager and anonymous callers cannot enumerate assessments through that RPC.
- Selecting one assessment loads only its frozen roster, result rows, attendance and feedback through the manager-only result reader.
- The manager audit control reads no more than 500 events for the selected assessment; each event is matched to a roster student without exposing unrelated assessment records.
- Empty results and missing RPCs show a safe unavailable state; no demo grades or fabricated roster entries are rendered.

- On mobile-width viewports, manager roster and audit tables remain readable through a contained horizontal scroll region without widening the page.

## Teacher-of-record reassignment matrix

- Publish an assessment with Teacher A and a frozen student roster.
- Reassign one roster student's subject assignment from Teacher A to Teacher B after publication; verify the assessment teacher_id and roster remain unchanged.
- Verify Teacher A can still read and grade the published assessment while Teacher A's account and teacher record are active.
- Verify Teacher B cannot read, mark attendance, or grade the historical assessment using its UUID.
- Deactivate Teacher A's account or teacher record; verify Teacher A loses RPC access, while the manager can still inspect and perform an audited correction.
- Create a new assessment after reassignment; verify it is owned by Teacher B and does not inherit Teacher A's roster or permissions.

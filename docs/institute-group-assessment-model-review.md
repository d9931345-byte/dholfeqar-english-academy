# Group assessment model — review decision

Status: design review only. No database objects are created by this document.

## Decision

Assessments are group/class subject events, not records attached to one student's current subject-teacher assignment. The teacher assigned to that class and subject owns daily and monthly paper-grade entry for the published roster; the manager retains oversight and audited override. The existing `institute_assessments_proposed.student_subject_id` design is rejected for release because it models an individual assignment and makes a class exam awkward to represent safely.

**Delivery format decision:** most institute exams are paper-based and held in person at the institute. Therefore `paper_in_person` is the default mode. Online assessment is an optional future/secondary mode and must never be assumed. For paper exams, the platform records the exam schedule and roster; students sit the paper in the institute, teachers mark the papers, then enter the grades into the platform. This is not an online exam-taking workflow.

## Required model

1. `institute_assessments_v2`: one assessment belongs to an academic year, class, subject, and teacher; includes title, type (`daily_exam` or `monthly_exam` at minimum), date, max score, instructions, lifecycle status, created/published/closed/cancelled metadata, `assessment_mode` defaulting to `paper_in_person`, and optional institute room/venue label.
2. `institute_assessment_roster_v2`: immutable snapshot of eligible student memberships and their subject-assignment IDs when the assessment is published. Primary key is (assessment_id, student_membership_id). Snapshot creation must validate that each student belonged to the class and had the matching active subject assignment on the assessment date.
3. `institute_assessment_attendance_v2`: separate attendance record for the actual exam sitting (unmarked, present, absent, excused), marked by the manager/assigned teacher. Exam attendance is not inferred from a lesson attendance record and is not the same as the academic result.
4. `institute_assessment_results_v2`: one result per assessment/student. States: pending, graded, absent, excused. Score is present only for graded; 0 is a valid graded score and must not be confused with absent. Paper exam grades are entered after the teacher marks the paper.
5. `institute_assessment_result_audit_v2`: append-only old/new state and score, actor, reason, timestamp. Corrections and status changes append audit and update result atomically.
6. Teacher gradebook reads expose only the teacher's own assessment and frozen roster; manager-only result-audit reads are bounded to one assessment. Exam-attendance marking is limited to the assigned teacher/manager and every correction is audited.
7. No hard deletes. Draft edits are allowed only to the creator/assigned teacher or manager; publication freezes the roster. Manager cancellation requires a reason and retains results/audit.

## Authorization

- Manager: create/edit/publish/close/cancel any assessment and read all institute results.
- Assigned teacher: create and manage their own daily/monthly paper assessments for the assigned class and subject, record exam attendance, and enter/correct marks after marking the physical papers for students in the frozen roster. They cannot enter grades for another teacher's subject or class.
- Student: read only their own published assessment, exam schedule, attendance, and result; draft assessments and private teacher feedback are never exposed.
- Verified guardian: read only linked child's published assessment and permitted attendance/result fields.
- Other teachers, unverified guardians, anonymous users: no access.
- Teacher feedback visibility must be explicit. Default private-to-manager-and-assigned-teacher; a separate student/guardian-visible field or visibility enum is required.

## Lifecycle

- Draft -> Published -> Closed; Draft -> Cancelled; Published -> Cancelled only through manager cancellation with a reason.
- Publication atomically snapshots the roster and creates pending result rows for every roster member, plus unmarked exam-attendance rows.
- For paper exams, the teacher/manager records who attended the in-person sitting separately from entering marks after paper correction.
- The assigned teacher enters each student's daily/monthly paper-exam score after physically marking the paper; grading changes pending -> graded. The platform stores the score and optional feedback; it does not conduct or auto-mark the paper exam. Attendance outcomes may set pending -> absent or excused, but attendance and result remain separate records. A result cannot be both graded and absent/excused.
- Corrections require a reason, preserve the prior state in the audit table, and enforce score <= max_score.
- Closed assessments are immutable except manager-authorized audited correction.
- Teacher-of-record rule: the teacher assigned to the class/subject when the assessment is published remains the owner of that assessment's frozen roster and retains grade/attendance authority if an individual student's subject assignment later changes. A newly assigned teacher does not inherit access to historical assessments. This authority is conditional on the original teacher account and teacher record remaining active; deactivation revokes that teacher's RPC access, but does not rewrite assessment ownership or the frozen roster. The manager retains historical read and audited correction authority.

## Required validations and tests before SQL consolidation

- Assessment class, subject, and teacher all match an active class-subject-teacher assignment.
- Assessment date is within the academic year and uses Asia/Baghdad for local date boundaries.
- Snapshot contains only approved active student memberships with matching class and subject assignment valid on assessment date.
- Concurrent publication is idempotent and cannot create duplicate roster, attendance, or result rows.
- Student/guardian read RPCs never expose draft, unpublished, manager-only feedback, or another student's result.
- Teacher A cannot read or grade Teacher B's assessment; teacher gradebook reader returns only the requested assessment when the caller is its assigned teacher or manager.
- Transfer after publication does not rewrite the frozen roster or silently transfer grading authority.
- Daily and monthly paper assessment creation, teacher-only grade entry for assigned classes/subjects, score lower/upper bounds, exam attendance, absent/excused transitions, close/cancel, duplicate requests, correction races, and audit append-only behavior are covered by pgTAP/integration tests.

## Superseded draft

`docs/sql/institute-assessments-results-review.sql` and `docs/sql/institute-assessment-result-rpcs-v2-review.sql` remain historical review artifacts only. Do not consolidate or deploy their single-student-assignment model. A new SQL draft must be authored against the group model above and reviewed as one dependency-ordered migration.

## Reassignment and deactivation boundary

Changing a student's current subject-teacher assignment after publication must not mutate the assessment's teacher_id, frozen roster, or historical subject-assignment reference. The original active teacher remains responsible for that published assessment; the replacement teacher is responsible only for assessments created/published under their own assignment. If the original teacher is deactivated, their access is revoked for security, while manager oversight and audited corrections remain available.

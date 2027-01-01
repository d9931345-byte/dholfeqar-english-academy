# Reconciliation: canonical student–subject–teacher relationship

Date: 2027-01-01  
Status: review decision recorded on the development branch. No production changes.

## Why this reconciliation is required

The original approved product specification and the automatic teacher-roster contract define the core academic relationship as **student + subject + assigned teacher**. A student's class/section is a separate administrative grouping. Teachers may teach the same subject across multiple classes/sections, and a student may have different teachers for different subjects.

The later review drafts `institute-class-teacher-assignment-review.sql` and `institute-timetable-attendance-review.sql` model a teacher as assigned to a class-section/subject. That is not a safe replacement for the original student-subject-teacher relationship and must not be treated as the canonical roster source.

## Canonical source of truth

Use the following conceptual model after schema reconciliation:

1. `institute_memberships`: approved student/teacher identity and academic year.
2. `institute_student_subjects`: the canonical, historical student-to-subject-to-teacher assignment. Each active row identifies one student membership, subject, teacher, effective start, and optional effective end.
3. `institute_classes` and `institute_class_assignments`: administrative class/section placement, independent from subject-teacher assignment.
4. `institute_teacher_subjects`: the teacher's eligibility to teach a subject/stage.
5. `institute_timetables`: a teaching occurrence connects a teacher, subject, class/section where applicable, day/time, and academic year. The student roster for that occurrence is derived from active `institute_student_subjects` plus applicable class placement; it is not inferred solely from class membership.

The exact physical columns and foreign keys must be finalized against the original database design document before migration. This note does not authorize creating these tables.

## Required behavior

- On application approval, validate each selected subject and preferred teacher, then create one final student-subject-teacher assignment per approved subject in the same transaction as approval.
- Validate that the teacher is active and eligible for that subject and stage.
- A student can have one active teacher assignment per subject at a time; different subjects may have different teachers.
- Teacher roster is derived automatically from current assignments and approved memberships. Teachers do not manually add students.
- Reassignment closes the previous assignment and inserts a new row; never overwrite historical teacher ownership.
- Class placement is independent. Moving a student to another class must not silently change their teacher for a subject.
- A teacher may teach one subject across several classes. Do not impose one teacher per class-section-subject as a global restriction unless a separately approved timetable conflict rule requires it.
- Attendance for a session is limited to students with an active subject assignment to that session's teacher and subject on the session date, plus the relevant class placement if the session is class-scoped.
- Financial allocations use the teacher attached to the relevant student-subject assignment/fee snapshot at the time the fee is issued. Later reassignment must not rewrite prior earnings.

## Drafts affected

Treat these later proposals as **superseded for canonical academic relationship design** until rewritten against this contract:

- `docs/sql/institute-class-teacher-assignment-review.sql`
- `docs/institute-class-teacher-assignment-pgtap-cases.md`
- `docs/sql/institute-timetable-attendance-review.sql`
- `docs/institute-timetable-attendance-pgtap-cases.md`

They remain in Git history for auditability, but must not be executed or used as a basis for production migrations.

## Next implementation/review steps

1. Reconcile exact names and constraints with `docs/future-generation-institute-database-design.md`.
2. Define one canonical `institute_student_subjects` table with date-aware history and unique active student/subject assignment.
3. Define teacher roster projection and RLS strictly from authenticated teacher mapping + active student-subject assignments.
4. Rewrite timetable/session/attendance drafts to reference the canonical subject assignment, not a teacher's exclusive class-section relationship.
5. Ensure monthly fee items snapshot the responsible teacher and subject so financial history remains stable.
6. Add pgTAP tests for multi-subject/multi-teacher students, cross-class teacher rosters, reassignment history, and attendance date boundaries.
7. Do not merge, deploy, or apply SQL without isolated tests and explicit production approval.

## Acceptance scenarios

- Student A studies English with Teacher A and Mathematics with Teacher B; both teachers see A only in their own subject roster.
- Teacher A teaches English in Sections A and B; the roster includes only students with active English assignment to A and correct class context.
- Student A moves from Section A to B; subject-teacher assignment remains unchanged unless manager explicitly reassigns it.
- Student A changes English teacher from A to C; A's current roster loses A, C's roster gains A, and historical assignment to A remains.
- A fee issued before reassignment continues to credit the original teacher; later fees use the current teacher.
- A teacher cannot enumerate other teachers' students by changing IDs or filters.

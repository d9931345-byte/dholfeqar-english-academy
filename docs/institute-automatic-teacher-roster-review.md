# Automatic student-to-teacher workflow

Status: REVIEW ONLY — design and implementation contract. No production database changes.

## Product decision

The institute uses automatic roster population. Teachers never manually add students to their own lists.

A student chooses the subjects they want to study and selects a preferred teacher for each subject in the institute application. Those choices are preferences until the manager approves the application and confirms the final allocation.

## End-to-end workflow

1. The student signs in to the platform and submits a separate institute application.
2. For each selected subject, the form displays only active teachers who teach that subject and are available for the student's stage. The student selects one preferred teacher per subject.
3. The application stores the choices as structured data, including stable teacher IDs (not names alone), subject identifiers/names, and the student's selected stage. The UI must not treat a display name as an authorization key.
4. The manager reviews the application, checks class capacity and the selected teachers, and may accept or change a preferred teacher.
5. On manager approval, one atomic server-side transaction:
   - changes the application to approved;
   - creates the student's institute membership linked to the authenticated user and application;
   - creates the student's class allocation if one is selected;
   - creates one current subject-teacher assignment for every approved subject;
   - records the manager and approval/allocation timestamps.
6. Once the transaction commits, the teacher roster query automatically includes the student for each matching active assignment. No manual roster-entry step exists.
7. If a teacher is changed later, the manager closes the prior assignment with `valid_to`, inserts a new current assignment, and the roster moves to the new teacher. Historical assignment rows remain for audit and financial/attendance history.

## What each dashboard shows

### Student
- Chosen subjects and preferred teachers while the application is pending.
- After approval: confirmed subjects, assigned teachers, class, and application status.
- If the manager changes a preferred teacher, show the final assigned teacher, not the unapproved preference.

### Manager
- Application subject choices and preferred teacher for each subject.
- A clear review action to confirm or change each teacher.
- Allocation validation: teacher active, teacher teaches selected subject, stage matches, and no duplicate active assignment.
- A saved audit trail for each approval and reassignment.

### Teacher
- Only students with a current, approved assignment to that teacher and subject.
- Student name, stage, class (when assigned), and relevant contact/academic details permitted by policy.
- Students appear automatically after the manager's approval transaction commits.
- No add-student control and no ability to assign or transfer students.

## Data and security contract

- The existing `institute_applications.subject_choices` must be validated and stored in a stable structured format. Each selected subject must identify a teacher preference by stable teacher ID, not only free-text teacher name.
- The current proposed `institute_student_subjects` table is the source of truth for final, current subject-teacher assignments. A row is current when `valid_to IS NULL` and `status = 'active'`.
- A teacher roster must be queried by the authenticated teacher's explicit account mapping to `institute_teachers.id`, joined to current assignments and approved memberships. Never accept a teacher ID supplied by the browser as proof of identity.
- The teacher-account mapping table is not yet present in production and must be added with manager-only linking and RLS.
- The teacher SELECT policy must restrict rows to assignments belonging to the authenticated mapped teacher. The policy must also ensure the linked membership is approved and active.
- Students can read only their own approved membership and assignments. They cannot write final assignments.
- Only the institute manager can approve applications, create final assignments, or reassign teachers.
- `profiles.role` remains unrelated to institute permissions.
- Do not expose guardian or other students' private details to a teacher.
- Keep academy records separate from institute records.

## Required server-side validations

- Student application belongs to the authenticated user.
- Application is pending and not already converted into a membership for the academic year.
- Each selected subject is valid for the student's stage.
- Each preferred/confirmed teacher exists, is active, and teaches that subject.
- The final allocation contains exactly one teacher for each approved selected subject, unless a manager explicitly records a documented exception.
- No duplicate active assignment exists for the same student and subject.
- Approval and assignment are atomic: if any validation fails, none of the approval/allocation writes commit.
- Reassignment closes the old row and inserts a new row; do not overwrite history.
- Class allocation capacity and stage/gender compatibility are checked independently.

## Current implementation status

- `institute_applications` exists in production and already has a `subject_choices` field.
- `institute_teachers` exists in production.
- `institute_memberships`, `institute_subjects`, `institute_classes`, `institute_class_assignments`, and `institute_student_subjects` are currently review-only proposed tables, not production tables.
- The existing review-only academic SQL contains a manager allocation RPC, but this does not yet implement the complete student-preference-to-approved-roster flow, teacher identity mapping, or teacher-scoped RLS.
- The teacher dashboard is currently a visual prototype and is not connected to live student data.
- Therefore automatic roster population is the approved product behavior, but it is not live yet.

## Acceptance tests before production

1. Student A selects English with Teacher A and Mathematics with Teacher B. After manager approval, A appears in Teacher A's English roster and Teacher B's Mathematics roster.
2. Before manager approval, neither teacher sees the pending student in their roster.
3. Student B selects a teacher who is inactive or does not teach the chosen subject; submission/approval is rejected with a clear validation message.
4. Manager changes Student A's English teacher from A to C; A disappears from A's current roster and appears in C's current roster, while the old assignment remains in history.
5. Teacher A cannot read Teacher B's students by changing request parameters or IDs.
6. A teacher cannot insert, update, or delete assignment rows directly.
7. An academy-only student and an unrelated signed-in user cannot see institute rosters.
8. A failed allocation rolls back the approval and all assignment writes.

## Release boundary

This document is a design contract only. Do not apply migrations, change production RLS, connect live roster queries, merge to `main`, or deploy without explicit approval and passing the acceptance tests.


## Minimal teacher roster projection — review addition

A separate review-only SQL proposal, `docs/sql/institute-teacher-roster-projection-review.sql`, defines a minimal projection maintained by database triggers. It exposes only the student's name, stage, current class label, subject, and the mapped teacher's current assignment. It deliberately excludes student/guardian phone numbers, home address, payment information, and manager notes.

The projection is synchronized after subject-assignment changes, class-assignment changes, and manager edits to the student's display-safe application fields. The teacher's SELECT policy is tied to the active teacher-account mapping and never trusts a teacher ID supplied by the browser.

This is still a proposal, not a live database feature. It must be reviewed together with its dependencies, tested with separate teacher accounts, and explicitly approved before production execution. The teacher dashboard remains disconnected until then.

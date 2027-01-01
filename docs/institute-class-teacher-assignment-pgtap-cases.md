# Institute class, section, and teacher assignment — pgTAP test plan

Date: 2027-01-01  
Status: specification only; not executed.

## Preconditions

- Run only in an isolated Supabase test environment.
- Requires the canonical membership model to be finalized first.
- Seed synthetic manager, student, teacher, class-section, and teacher-account records.
- Do not use production student or guardian data.

## Class and section integrity

1. A class section is unique by academic year, stage, gender, branch, and section code.
2. Capacity is a required positive integer within the configured range (1–60).
3. A closed or paused section cannot accept new active student or teacher assignments.
4. Section stage, gender, branch, and academic year must match the student's approved application and membership.\n5. Sixth Preparatory sections require branch = `scientific` or `literary`; Third Intermediate sections require branch = NULL.\n6. A Sixth Scientific student cannot be assigned to a Sixth Literary section, or vice versa.
5. The value and meaning of `branch` must remain consistent with the existing application field; do not silently rename it.

## Student placement

1. Only approved student memberships can be assigned.
2. A student's membership year must equal the target class year.
3. A student can have at most one active class assignment at a time.
4. Reassignment ends the old active assignment and creates the new assignment atomically.
5. A paused or ended assignment does not appear in the active class roster.
6. Capacity cannot be exceeded, including under concurrent manager requests.
7. A student cannot create, update, pause, or end their own assignment.

## Teacher subject assignment

1. Only approved teacher memberships can be assigned.
2. Teacher membership year must equal class year.
3. Teacher membership must resolve to the same user as the active existing `institute_teacher_accounts` mapping.
4. Assigned subject must match the existing `institute_teachers.subject` value for that teacher.
5. Only one active teacher may own a given subject in a given class section.
6. A teacher may teach multiple sections, but each teacher record/account is mapped to exactly one subject.
7. Paused/ended assignments do not grant roster access.
8. Teachers cannot create or modify their own assignments.

## Authorization and privacy

1. Manager can create/update sections and assign/reassign/pause/end students and teachers.
2. Non-manager cannot invoke manager mutation RPCs, including with forged user IDs.
3. Teacher A sees only active class/subject assignments linked to their own approved teacher membership.
4. Teacher A sees only students currently assigned to the relevant class section.
5. Teacher roster projection excludes home address, guardian phone, payment status, balances, receipts, and application manager notes.
6. Student sees their own current class/subject timetable only.
7. Unrelated users and anon cannot read private assignment or audit tables.
8. Audit data is readable only by manager; client roles cannot update or delete audit rows.

## Audit and transaction behavior

1. Every manager mutation writes actor, action, target, before state, and after state.
2. Assignment change and audit insert commit or roll back together.
3. Repeated request/retry must not create duplicate active assignments.
4. Concurrent requests cannot create two active class placements for one student.
5. Concurrent teacher assignment requests cannot create two active teachers for the same section/subject.
6. Failed validation leaves both operational rows and audit unchanged.

## Release gate

Implement executable pgTAP tests and pass them in an isolated test project. Review RPC security-definer ownership, fixed search_path, EXECUTE grants, row-lock behavior, capacity race handling, and RLS projections. This document and the paired SQL are not production approval and have not been executed.


## Additional allocation and roster hardening cases

- Two managers concurrently allocate different students to the final available seat in one class: only one transaction succeeds; the class row lock serializes the capacity check and no over-capacity state is committed.
- Two managers concurrently allocate the same student: the membership row lock and one-current-class unique index permit only one current class placement.
- The allocation JSON contains a malformed UUID, missing key, duplicate subject, unknown subject, or teacher from another subject: the whole transaction rolls back, including the class assignment.
- The number and identity of submitted subject assignments exactly match the student's approved `subject_choices`; missing or extra subjects are rejected.
- A class that is inactive, has a different academic year, stage, or gender is rejected.
- A transfer into a full class fails without closing the student's existing class or teacher assignments.
- A transfer that changes only one subject's teacher preserves other subjects' intended assignments; any implementation that replaces the entire subject set must submit and validate the complete set atomically.
- A suspended or archived student membership immediately loses teacher roster visibility, even if a stale projection row remains.
- Re-approving the membership restores only currently active subject assignments to the teacher roster.
- Deactivating either the teacher mapping or teacher record immediately removes teacher roster access.
- The roster RLS policy verifies both active mapping/teacher and the live approved membership/application/current assignment, not just the cached projection row.
- A class change refreshes the current class label, while the roster projection continues to omit student/guardian contact and financial information.

These cases are review requirements only and remain unexecuted.
\n\n## Scientific/literary branch coverage\n\n- Create separate Sixth Preparatory sections for scientific boys, scientific girls, literary boys, and literary girls.\n- Reject Sixth Preparatory sections with a NULL or unsupported branch.\n- Reject Third Intermediate sections with a non-NULL branch.\n- Reject allocation and transfer when the section branch differs from the approved application branch.\n- Confirm the branch remains visible in manager class filters and roster context without exposing guardian/contact data.\n
# Academic operations and guardian-link acceptance tests

Status: test specification only. No database tests have been executed.

## Guardian identity and privacy
1. A pending guardian link exposes no child profile, attendance, grades, timetable, notes, fees, or receipts.
2. A manager verifies a link only when guardian and student memberships are approved, active, and in the same academic year.
3. A rejected or revoked link exposes no student data, including through direct table/view queries.
4. One guardian can have two or more verified children; each child is isolated from unrelated children.
5. Duplicate current verified link requests cannot create duplicate active links under concurrent requests.
6. A guardian membership cannot be used as a student membership and vice versa.
7. A guardian cannot self-verify, change review metadata, or insert/update/delete link rows directly.

## Timetable
1. Only a manager can create, update, or cancel a timetable session.
2. Session assignment must be current, active, and match the selected class and academic year.
3. A teacher cannot be scheduled for overlapping sessions across two classes.
4. A class cannot have overlapping sessions.
5. Concurrent attempts to book the same teacher/class time range result in at most one success.
6. Cancelled sessions remain auditable and are excluded from upcoming timetable views.
7. Session date is consistent with Asia/Baghdad local date.

## Attendance
1. Only the manager or teacher assigned to that exact subject assignment can mark attendance.
2. Teacher A cannot mark or inspect attendance for Teacher B's assignment.
3. One attendance row per student per session; retries are idempotent.
4. A student must have a valid active subject and class assignment for the session.
5. Corrections require a reason and append-only audit record.
6. Students see only their own attendance; guardians see only currently verified linked children.
7. Attendance status values are limited to present, absent, late, excused.

## Teacher notes
1. Only the manager or assigned teacher can create a note for a matching active student-subject assignment.
2. Manager-only notes are not visible to students or guardians.
3. Student/verified-guardian notes appear only to that student and currently verified guardians.
4. Teacher A cannot access Teacher B's notes by changing IDs.
5. Edits and archive actions preserve an audit trail; no hard deletes.

## Role matrix to execute
Run every relevant case as: anon, unrelated user, Student A, Student B, Teacher A, Teacher B, Guardian A, Guardian B, and manager. Verify both direct REST queries and RPC calls. Include concurrent transactions for link verification, timetable overlap, attendance retries, and teacher reassignment.

## Exit criteria
No release until every test passes in an isolated Supabase project, RLS is verified independently of the UI, and the exact migration sequence is reviewed and explicitly approved by the manager.

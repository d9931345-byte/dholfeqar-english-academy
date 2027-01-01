# Institute timetable and attendance — pgTAP test plan

Date: 2027-01-01  
Status: specification only; not executed.

## Timetable
1. Weekday is 0–6; end time is later than start; valid-until is not before valid-from.
2. Slot class equals the teacher assignment's class; subject is sourced from that assignment.
3. Paused/ended classes or teacher assignments cannot receive active slots.
4. Active slots cannot overlap for the same teacher or class, including concurrent requests.
5. Only manager can create, update, pause, or end slots.

## Sessions
1. A session inherits class, teacher, and subject from its timetable slot.
2. One slot cannot generate duplicate sessions on the same date.
3. Cancelled sessions reject attendance.
4. Only manager or the assigned teacher can complete/cancel a session.
5. Teacher cannot create a session under another teacher's assignment.

## Attendance
1. Allowed states: present, absent, late, excused.
2. Late requires positive minutes_late; other states require it to be null.
3. Student must have approved membership and active class assignment on session_date.
4. Student's active class must match the session class, accounting for transfers.
5. Only manager or assigned teacher can mark attendance.
6. One record per student/session; retries are idempotent.
7. Attendance cannot be marked for cancelled sessions.
8. Student and guardian cannot create or edit attendance.
9. Corrections require authorization and a reason; old/new state is audited atomically.
10. Client roles cannot hard-delete attendance.

## Privacy
1. Student reads only own timetable and attendance.
2. Guardian reads only verified active linked child's permitted data.
3. Teacher reads only own assigned sessions and attendance.
4. Teacher never receives home address, guardian phone, payment status, balance, or receipts.
5. Unrelated users and anon see no private Institute data; manager sees all.
6. Attendance audit is manager-only.

## Reporting
1. Counts are derived from attendance records.
2. Cancelled sessions are excluded from attendance denominators.
3. Excused absences are reported separately with explicit percentage policy.
4. Missing attendance is not silently counted as absence.
5. Date and academic-year filters are consistent.

## Release gate
Implement and pass executable pgTAP tests in an isolated test project. Review overlap-race prevention, date-aware assignment checks, RPC ACL/search_path, and privacy-safe views. SQL is review-only and not executed.

# Student approval RPC — pgTAP test cases

Status: specification only; not executed.

The tests target `public.institute_approve_student_application(uuid,text)` after the canonical membership migration exists in an isolated test project.

1. Authenticated manager can approve a pending application and receives a membership UUID.
2. Existing application row becomes approved, with reviewer equal to auth.uid(), a non-null review timestamp, and the supplied trimmed manager note.
3. Exactly one approved student membership is created with the same user_id, academic_year, and application_id.
4. Applicant cannot execute the RPC successfully.
5. Anonymous cannot execute the RPC.
6. An authenticated user not listed in institute_admins cannot execute the RPC.
7. Rejected application cannot be approved.
8. Already-approved application with its matching membership returns the existing membership ID and does not create another row.
9. Approved application missing its membership fails closed with a clear consistency error; it must not silently create a second path without manager review.
10. Duplicate student membership for the same user/year is rejected.
11. Concurrent manager requests for one application result in exactly one membership.
12. If membership insert fails, application status/review fields roll back with the transaction.
13. Client-supplied values cannot override user_id, reviewer identity, academic year, or membership type.
14. Manager note is trimmed, blank becomes NULL, and stored length never exceeds the approved limit.
15. The RPC has a fixed empty search_path, fully qualified object references, no PUBLIC/anon EXECUTE, and only authenticated EXECUTE.
16. Existing Academy profile roles and Academy course/enrollment policies remain unchanged.
17. The function is called through Supabase RPC with actual JWT claims; do not simulate manager status by setting a client-controlled profile field.

Do not mark any test passed until it has been run and its output recorded.

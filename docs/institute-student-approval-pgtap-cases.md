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


## Registration and rejection workflow additions

18. The application database rejects a student name with fewer than four whitespace-separated name parts, even when a request bypasses the browser.
19. Arabic-Indic and Persian-Indic phone digits are normalized to ASCII digits by the form before submission; both student and guardian numbers must satisfy the 11-digit Iraqi mobile format.
20. The form accepts one through seven subject choices only; every preferred teacher ID is treated as a preference and must be revalidated by the manager's later allocation workflow before it becomes an active assignment.
21. Only a manager can execute `institute_reject_student_application`; anon, applicant, and unrelated authenticated users are denied.
22. Rejection updates only a pending application, records the authenticated manager and timestamp, trims/caps the note, and does not create a membership.
23. A concurrent approval/rejection race results in exactly one terminal decision; the losing operation fails without overwriting the winning state.
24. Manager UI approval calls `institute_approve_student_application`, and rejection calls `institute_reject_student_application`; no direct client UPDATE is used for application decisions.

All cases remain unexecuted specifications until run against an isolated Supabase environment.


25. The database accepts four or more non-empty whitespace-separated name parts, and rejects fewer than four; repeated spaces or tabs between parts do not change the count.
26. The browser rejects fewer than four name parts with the explicit Arabic validation message, and accepts four or more names before sending the request.
27. Arabic-Indic and Persian-Indic phone digits pass native form validation, are normalized to ASCII digits, and are then checked against the exact Iraqi 11-digit format; malformed lengths and prefixes are rejected.
28. The browser submits the normalized name with at least four parts (single spaces between parts), not the original string containing repeated whitespace.

Cases 25–28 are added test requirements only. They have not been executed; do not interpret source review as passing tests.

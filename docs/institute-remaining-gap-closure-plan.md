# Institute remaining-gap closure plan — 2027-01-01

Status: branch-only engineering review. No production SQL, merge, or deployment has been performed.

## Completed in this review batch
- Guardian link request, manager verification/rejection, and manager revocation RPC draft.
- Attendance marking and reasoned correction RPC draft with an audit table.
- Timetable manager save/cancel and teacher-note save RPC draft.
- Cancellation reason is stored separately from the room label.
- All SQL artifacts are explicitly review-only and end in ROLLBACK.

## Still incomplete — must not be described as live-ready

### P0 — data model and security blockers
1. **Timetable model is not yet fit for group teaching.** Current session row references one student-specific `institute_student_subjects` assignment as the teacher/subject anchor while also storing a class. That does not prove every student in the class has the same subject/teacher assignment and may cause false attendance/session eligibility. Redesign before release:
   - session belongs to class + subject + teacher, not one student's assignment;
   - add a session roster/snapshot or validate active class students and their matching subject assignments at attendance time;
   - teacher identity must resolve from the session's teacher mapping;
   - retain historical roster membership for audit.
2. **Guardian request concurrency:** request RPC needs a transaction-scoped advisory lock on guardian/student pair before checking/creating pending requests. Add a unique partial index for one pending request per pair. Test concurrent retries.
3. **Guardian lifecycle constraints:** verify/reject/revoke transitions and review metadata must agree with the table CHECK constraints. Decide whether rejected requests may be resubmitted and preserve request history without duplicate active links.
4. **Attendance correction audit:** ensure audit table/table owner and manager-only read path are included in final migration. Add explicit correction policy for historical teacher assignments and manager override.
5. **Teacher notes:** add append-only note change audit, archive RPC, and role-scoped note read models. Parent visibility must require both explicit visibility and a current verified guardian link.
6. **Read models:** no approved student, teacher, guardian, or manager read views/RPCs yet for timetable, attendance, notes, classes, subjects, results, finance, receipts. Do not grant broad table access as a shortcut.
7. **RPC consistency:** review all SECURITY DEFINER owners, fixed search_path, EXECUTE ACLs, input validation, locking, and cross-table invariants in one consolidated migration. Check that helper functions are not accidentally executable by anon/public.
8. **Schema ordering:** consolidate dependencies so the migration creates memberships before academic organization, then timetable/attendance/notes, then RPCs/views/policies. Remove duplicate or conflicting definitions.

### P1 — academic operations
9. Implement assessment creation, publish/close, assigned-teacher grading, score bounds, correction audit, and published-only student/guardian results.
10. Implement schedule display and conflict tests after the timetable model redesign.
11. Add absence and low-score notification event generation, user preferences, delivery retries, and provider-cost controls. No attendance notifications.
12. Implement teacher roster read projection and ensure it contains only minimal student details.
13. Implement parent verified-child selector and parent portal entry only after read models pass privacy tests.

### P1 — finance and receipts
14. Finance SQL/RPC drafts remain review-only. Missing reversal/refund workflow, manager manual allocation, approved opening cash balance, and end-to-end reconciliation.
15. Resolve academic-year/time-zone boundaries for monthly fees and reporting.
16. Keep cash and Mastercard as manager-verified manual receipt methods; no payment gateway or subscription assumption.
17. Connect student/teacher/parent finance panels to verified views only; test 60/40 split and institute expenses deducted from institute share only.
18. Browser print templates exist; test real receipt printer output and paper widths. Silent thermal printing is not implemented.

### P2 — dashboards and UX
19. Student dashboard still has placeholder academic sections and expects proposed membership/finance objects not yet deployed.
20. Teacher dashboard has placeholder schedule, attendance, grades, notes, finance and counts; roster projection must be deployed and tested first.
21. Parent dashboard is static and must remain unavailable until verified links and privacy-safe read models exist.
22. Manager UI approval/rejection calls review RPCs that are not deployed. Connect class/teacher allocation, attendance, timetable, results, finance, and audit pages only after their RPCs exist.
23. Portal must expose parent login only after parent membership provisioning is implemented.
24. Build a responsive mobile preview with synthetic data only; do not put production credentials or real student data into preview hosting.

### P0 — test and release gates
25. Create an isolated Supabase test project or local Supabase stack; production is not a test environment.
26. Execute pgTAP/integration tests for manager, student A/B, teacher A/B, guardian A/B, anonymous user, and service role.
27. Include concurrent approval, class capacity, teacher/class timetable overlaps, attendance retries/corrections, guardian-link races/revocation, note visibility, result correction, and finance reconciliation.
28. Verify function ownership, grants, RLS bypass behavior, and direct REST access to every sensitive table.
29. Run browser end-to-end tests for student, teacher, parent, and manager panels.
30. Produce one ordered consolidated migration plus rollback/recovery plan; send the exact SQL and test evidence for review.
31. No merge to `main`, production SQL, or deployment until the user explicitly approves the exact reviewed migration and deployment separately.

## User-facing readiness rule
A feature is **implemented** only when its schema, secure RPCs, read model, UI integration, and automated tests are complete. A draft SQL file or static dashboard is not an active feature.

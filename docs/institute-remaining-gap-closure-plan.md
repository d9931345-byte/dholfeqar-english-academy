# Institute remaining-gap closure plan — 2027-01-01

Status: branch-only engineering review. No production SQL, merge, or deployment has been performed.

## Latest engineering decisions — 2027-01-01
- Rejected the single-student-subject assessment draft for release: assessments are class + subject + teacher events and require a frozen student roster at publication. See `docs/institute-group-assessment-model-review.md`.
- Added a group-based assessment v2 schema and lifecycle RPC review draft. Paper/in-person at the institute is now the default assessment mode; online is optional. Publication creates a frozen roster, pending results, and separate unmarked exam-attendance rows. Teachers are responsible for entering daily and monthly paper-exam marks for their own assigned class/subject, after grading the physical answer sheets. The manager retains oversight and audited override. The platform is a gradebook for these paper exams, not an online exam engine. This is still review-only and has unresolved role-specific read models and isolated tests.

## Completed in this review batch
- Added a bounded-date-range timetable v2 read RPC for manager, active assigned teacher, rostered student, and verified guardian.
- Added a role-scoped group-attendance v2 read RPC; unmarked attendance remains NULL rather than being mislabeled absent.
- Added a manager-only, bounded attendance correction-audit read RPC; direct audit-table access remains revoked.
- Added a teacher-note read RPC: manager sees active notes; active teachers see notes only for their current assignments, including their own manager-only notes.
- Guardian link request, manager verification/rejection, and manager revocation RPC draft.
- Guardian duplicate pending requests are now serialized with an advisory transaction lock and guarded by a partial unique index.
- Attendance marking and reasoned correction RPC draft with an audit table (still tied to the earlier timetable draft and must be rewritten for v2).
- Teacher-note save RPC draft (still missing append-only change audit and archive RPC).
- Identified and documented that a group timetable must not be modeled as one student's subject assignment.
- Added a normalized group timetable v2 review draft: class + subject + teacher, with a roster snapshot of eligible students.
- Added class/teacher overlap checks with transaction-scoped advisory locks in the v2 creation draft.
- Added attendance marking/correction RPC drafts aligned to the group timetable roster snapshot.
- Added teacher-note archive and append-only audit table draft plus a student/verified-guardian read RPC that excludes manager-only notes.
- Added a replacement teacher-note save RPC draft that appends created/updated audit events in the same transaction; the previous save RPC is superseded for consolidation.
- Added assessment draft creation, publication, result grading, and audited result correction RPC drafts.
- All SQL artifacts are explicitly review-only and end in ROLLBACK.

## Still incomplete — must not be described as live-ready

- The academic-organization SQL transaction-boundary defect is fixed in the review artifact; this is a static source check only, not a PostgreSQL execution or schema validation.

### P0 — data model and security blockers
1. **Timetable v2 is a design draft, not complete.** The new `institute-group-timetable-v2-review.sql` uses class + subject + teacher and snapshots eligible students. A separate role-scoped timetable read RPC now exists. The earlier timetable and attendance drafts still target the superseded shape and must not be consolidated. Before release:
   - session belongs to class + subject + teacher, not one student's assignment;
   - add a session roster/snapshot or validate active class students and their matching subject assignments at attendance time;
   - teacher identity must resolve from the session's teacher mapping;
   - retain historical roster membership for audit;
   - add v2 update/cancel RPCs and rewrite attendance to validate the snapshot;
   - test concurrent class and teacher overlaps using isolated identities.
2. **Guardian request concurrency:** advisory lock and one-pending partial unique index are now in the review draft; still test concurrent retries in an isolated database.
3. **Guardian lifecycle constraints:** verify/reject/revoke transitions and review metadata must agree with the table CHECK constraints. Decide whether rejected requests may be resubmitted and preserve request history without duplicate active links.
4. **Attendance correction audit:** table, correction RPC, and manager-only audit read RPC drafts exist; still verify the audit table schema and v2 session FK alignment, finalize historical assignment correction rules, and test manager override.
5. **Teacher notes:** append-only audit table, archive/read RPC, audited save RPC, manager audit reader, and role-scoped teacher read model drafts now exist. Still verify active-assignment/teacher-of-record behavior and test guardian-link revocation races, teacher transfer/deactivation, and note visibility.
6. **Read models:** timetable v2 and group-attendance v2 now have review-only role-scoped read RPCs. Still missing approved read models for teacher notes, classes, subjects, results, finance, and receipts. Both RPCs need isolated role tests before release. Do not grant broad table access as a shortcut.
7. **RPC consistency:** review all SECURITY DEFINER owners, fixed search_path, EXECUTE ACLs, input validation, locking, and cross-table invariants in one consolidated migration. Check that helper functions are not accidentally executable by anon/public.
8. **Schema ordering:** consolidate dependencies so the migration creates memberships before academic organization, then timetable/attendance/notes, then RPCs/views/policies. Remove duplicate or conflicting definitions.

### P1 — academic operations
9. Assessment lifecycle design is now corrected to class + subject + teacher with an immutable publication roster. The old single-student-assignment SQL/RPC drafts are superseded and must not be deployed. New group-based schema/RPCs include daily_exam and monthly_exam types and teacher-owned mark entry after paper correction; absent/excused handling, close/cancel, published-only student/guardian reads, teacher feedback privacy, teacher gradebook and manager-only result-audit reader drafts plus audited teacher/manager exam-attendance marking now exist; a synthetic-data-only teacher gradebook interaction has also been added to preview/index.html (no database connection or persistence); guardian result reader, manager-wide results reader, student UI/teacher UI integration, and isolated tests remain to be built.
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


## Status reconciliation addendum — 2027-01-01

This addendum supersedes older checklist statements above where later branch work has completed additional UI or review-RPC drafts. It does not waive the production, migration, or test gates.

### Branch-only work now present
- Manager, teacher, student, and parent portal UI integrations have been added for the proposed Institute workflows; the teacher payout voucher UI includes draft/print/reprint/cancel/signed-confirm flows.
- Review-only SQL drafts now include manager and role-scoped read RPCs for applications, finance, expenses, payroll, teacher finance/payout history, timetable, attendance, notes, assessments/results, and guardian-linked child records.
- Teacher access hardening now requires an active teacher mapping, active teacher record, and matching approved canonical teacher membership across assessment management/read, timetable and attendance reads, attendance marking/correction, teacher notes read/write, teacher finance and payout history, and the teacher roster RLS policy.
- Teacher roster projection includes canonical class_id; timetable read returns class_id; teacher attendance UI matches roster by class_id plus subject.
- Legacy immediate teacher payout RPC is proposed for authenticated/public/anon EXECUTE revocation; the signed-voucher workflow is the intended manager UI path.
- These integrations depend on review-only SQL and have not been activated in production.

### Remaining release blockers
1. No single ordered consolidated migration has yet been produced and reconciled against the verified live production schema. Several older SQL drafts are superseded and must be excluded; function definitions, dependencies, indexes, triggers, grants, RLS and rollback order need one final static review.
2. The feature branch is currently diverged from main (482 commits ahead, 6 behind at the latest comparison). Do not merge blindly; review the six main-side commits and reconcile conflicts before proposing a merge.
3. Finance reversal/refund RPCs remain unimplemented until the owner chooses the policy for teacher earnings already paid before a receipt reversal. No automatic teacher recovery or deduction may be invented.
4. Opening cash/card balance, manual allocation, monthly timezone/accounting boundary and complete end-to-end finance reconciliation remain open.
5. Guardian and employee membership provisioning, notification event delivery/retries/preferences/provider cost controls, and some operational read-model/RLS details still require completion or explicit scope decisions.
6. The static preview is not a live database-connected environment. Render service creation was blocked by billing; do not claim a hosted Render preview is available.
7. The full disposable-environment pgTAP/integration/browser test suite has not been run. All tests remain deferred to the comprehensive final test phase.

### Non-negotiable release gate
- Keep all SQL as review-only until the exact consolidated migration is presented and explicitly approved.
- No production SQL, merge to main, or deployment without separate explicit approval.
- A feature is not production-ready until schema, secure RPCs, read models, UI integration, and automated tests are complete.


### Main-branch divergence review — 2027-01-01
- [x] Inspected the six commits present on main after the common merge base.
- [x] The six commits concern Institute page/script source additions, gap-register documentation/revert history, and finance/payout review documentation. No production database migration or live schema change was identified in those six commit diffs.
- [x] Confirmed the gap-register deletion on main was subsequently reverted by a later main-side commit; the feature branch retains its own gap-closure register and later updates.
- [ ] Do not merge or rebase automatically: GitHub connector exposes compare and PR operations but no safe conflict-resolving rebase/merge-tree workflow in this session. A manual conflict-resolved integration still needs review before any PR can be considered.
- No default-branch mutation, pull request merge, production SQL, or deployment was performed during this review.

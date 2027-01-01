# GEEL AL-MUSTAQBAL INSTITUTE — master release-closure plan

Date: 2027-01-01
Branch: `feature/future-generation-institute-private`

Status: branch-only organization and review. This document is the single working index for closing the Institute release. It is not a migration, test report, merge approval, or deployment authorization.

## 1. Non-negotiable release controls

- Do not execute SQL against production until the exact consolidated migration has been reviewed and explicitly approved by the owner.
- Do not merge to `main`, rebase destructively, or deploy without separate explicit approval.
- Comprehensive tests remain deferred until the implementation and migration review are complete, as previously requested.
- A UI that calls a review-only RPC is not live functionality. A feature is complete only after schema, secure RPC, read model, UI, and automated tests all pass.
- Keep the existing Academy authentication/profile model intact. Institute membership is separate; do not alter `profiles.role`.
- Preserve the verified production objects and names: `institute_admins`, `institute_applications`, `institute_teachers`, and `institute_teacher_accounts`. Do not rename their existing columns as part of Institute consolidation.

## 2. Authoritative schema and migration dependency order

The final migration must be assembled in this order. Each section must be statically reconciled against the verified production inventory before it can be considered a candidate migration.

1. **Preflight and existing-schema compatibility**
   - Recheck production table columns, constraints, indexes, function signatures, owners, grants, RLS and Edge Function assumptions.
   - Preserve the live application fields: `student_name`, `stage`, `gender`, `branch`, `subject_choices`, `student_phone`, `home_address`, `guardian_name`, `guardian_phone`, `status`, `academic_year`.
   - Preserve the live teacher identity source: `institute_teachers.id` plus `institute_teacher_accounts.teacher_id/user_id`.
   - Recheck the four-name student requirement and existing data before adding/validating any constraint.

2. **Canonical membership foundation**
   - Use one `institute_memberships` model for student, teacher, guardian and employee membership types.
   - Student approval must atomically update the application and create the approved student membership.
   - Teacher membership must map to the existing teacher/account identity; never duplicate teacher records.
   - Guardian and employee provisioning must be explicitly designed; employee login may be excluded from first release if no authenticated employee portal is in scope.
   - Review all status transitions and approval metadata.

3. **Academic organization**
   - Subjects, classes, class assignments and student-subject-teacher assignments.
   - Sixth Preparatory requires scientific/literary branch; Third Intermediate branch remains NULL.
   - One current class per student; one current teacher per student-subject; preserve historical assignment rows.
   - Validate class capacity, stage/gender/branch, subject choice, teacher subject and academic year atomically.

4. **Teacher identity and minimal roster projection**
   - One active teacher account mapping to one teacher record.
   - Approved canonical teacher membership required for every teacher operation.
   - Roster projection must expose only minimum student details and canonical class identity.
   - Keep teacher account linking/activation manager-only and audited.

5. **Guardian links and privacy**
   - Guardian membership and manager-verified child links, with request, approve, reject and revoke lifecycle.
   - Pending/revoked links expose no child data.
   - Guardian can access multiple children only through individually verified links.
   - Parent reads must remain scoped to verified links on every RPC call.

6. **Timetable and attendance v2**
   - Use the group timetable model: class + subject + teacher, with a historical roster snapshot.
   - Include manager creation, reschedule/cancel and append-only audit.
   - Attendance marking/correction validates the session roster and approved assigned teacher; corrections require reason and audit.
   - Unrecorded attendance remains NULL/not recorded, not absent.
   - Exclude earlier timetable/attendance drafts tied to the superseded single-student model.

7. **Teacher notes**
   - Use the audited save/update, archive, manager audit, teacher read and student/verified-guardian read designs.
   - Manager-only notes must never appear in student/guardian readers.
   - Recheck assignment transfer, teacher deactivation, guardian revocation and visibility races.

8. **Group assessments and results**
   - Use class + subject + teacher assessment events with frozen roster at publication.
   - Paper/in-person is the default; online is optional and is not the Institute's core teaching delivery.
   - Include exam attendance, pending/graded/absent/excused states, teacher-owned grading, manager audited correction and published-only student/guardian reads.
   - Exclude the superseded single-student-subject assessment design.

9. **Finance and accounting**
   - Confirmed active student-subject-teacher assignment is the source of the monthly fee item teacher snapshot.
   - Actual received allocations only: 60% to the teacher for that subject, 40% to the Institute. Expenses are deducted from Institute's 40% only.
   - FIFO allocation; unapplied overpayment remains student credit and creates no teacher earnings until applied.
   - Cash and Mastercard remain manager-verified manual methods; no gateway is implied.
   - Payroll defaults to 250,000 IQD but is manager-adjustable; historical payroll snapshots remain immutable.
   - Complete manager finance reads, employee/payroll setup, expense history, teacher self-finance and payout history.
   - Add opening cash/card balances only through documented approved opening entries.
   - Set monthly accounting timezone and period boundaries before relying on monthly reports.
   - Add manager-only, reason-required, append-only receipt/expense/payout/payroll correction flows.
   - **Teacher-paid receipt reversal policy:** no automatic recovery or deduction from future teacher earnings. Preserve signed historic payout. Represent already-paid teacher share as a separately identified pending settlement for manager review. Block a reversal if that amount cannot be safely represented. Any later recovery requires a separate documented, approved, reasoned settlement and teacher-facing acknowledgement.
   - Signed teacher payout voucher flow: draft, print, physical teacher signature, manager confirmation, audited posting; unsigned drafts do not count as paid.

10. **Notifications**
    - Only absence alerts and low-score alerts are in scope; no attendance notifications.
    - Add event generation, preferences, retry/delivery state and provider-cost controls only after selecting an actual provider and confirming costs/consent.
    - Do not assume WhatsApp automation or a paid provider is available.

11. **Role-scoped read models, RLS and RPC security**
    - Manager, teacher, student and verified guardian read models must be least-privilege and bounded.
    - Review every SECURITY DEFINER owner, fixed search_path, EXECUTE ACL, helper exposure, manager authorization, input validation, idempotency and concurrency lock.
    - Direct access to sensitive base tables must not be granted as a shortcut.
    - Preserve the shared finance outflow advisory lock across payout, expense, payroll and any new reversal/settlement writer.

12. **UI and portal integration**
    - Manager portal: applications, teacher/class management, student allocation, timetable, attendance, assessments/results, finance, expenses/payroll, payout vouchers and audit.
    - Teacher portal: own roster, timetable, attendance, notes, assessments/gradebook, own finance and payout history.
    - Student portal: own approved profile, confirmed class/subjects/teachers, timetable, attendance, published results, permitted notes and own finance.
    - Parent portal: verified-child selector, child timetable, attendance, published results, shareable notes, fees and receipts only.
    - Do not expose parent login/route until guardian provisioning and verified-link backend controls are ready.
    - Confirm mobile/desktop navigation, session expiry, denied states, print layout and actual printer compatibility in final tests.

13. **Migration and release packaging**
    - Produce one ordered migration plus explicit rollback/recovery plan.
    - Mark superseded drafts and exclude them from the consolidated migration.
    - Compare every function signature called by HTML/JS with the final RPC definition and grants.
    - Generate a manifest of included files, excluded/superseded files and dependency order.
    - No production application until owner reviews the exact migration and explicitly approves.

## 3. Current review artifacts by domain

The exact candidate ordering, per-file inclusion decisions, exclusions and static assembly checks are maintained in `docs/INSTITUTE-MIGRATION-ASSEMBLY-REGISTER.md`. That register is the working checklist for authoring the consolidated migration; this master plan remains the overall release index.

The following files are inputs to reconciliation, not independent production migrations:

- Foundation: `docs/sql/institute-phase1-foundation-review.sql`
- Academic organization: `docs/sql/institute-academic-organization-review.sql`
- Teacher identity and roster: `docs/sql/institute-teacher-identity-roster-review.sql`, `docs/sql/institute-teacher-roster-projection-review.sql`
- Guardian links: `docs/sql/institute-guardian-link-rpcs-review.sql`, `docs/sql/institute-academic-operations-guardian-review.sql`
- Timetable: `docs/sql/institute-group-timetable-v2-review.sql`, `docs/sql/institute-group-timetable-read-v2-review.sql`, `docs/sql/institute-group-timetable-audit-v2-review.sql`
- Attendance: `docs/sql/institute-group-attendance-v2-review.sql`, `docs/sql/institute-group-attendance-read-v2-review.sql`, `docs/sql/institute-group-attendance-audit-read-v2-review.sql`
- Notes: `docs/sql/institute-teacher-note-save-audit-v2-review.sql`, `docs/sql/institute-teacher-notes-teacher-read-v2-review.sql`, `docs/sql/institute-teacher-notes-audit-read-v2-review.sql`
- Assessments: `docs/sql/institute-group-assessments-v2-review.sql`
- Manager read/write support: `docs/sql/institute-manager-application-read-v2-review.sql`, `docs/sql/institute-manager-dashboard-metrics-v2-review.sql`, `docs/sql/institute-manager-class-management-v2-review.sql`, `docs/sql/institute-manager-identity-oversight-v2-review.sql`
- Finance: `docs/sql/institute-finance-review.sql`, `docs/sql/institute-finance-rpcs-review.sql`, `docs/sql/institute-finance-settlement-review.sql`, `docs/sql/institute-manager-finance-read-v2-review.sql`, `docs/sql/institute-manager-receipts-payroll-read-v2-review.sql`, `docs/sql/institute-manager-expense-history-v2-review.sql`, `docs/sql/institute-manager-payroll-setup-v2-review.sql`, `docs/sql/institute-parent-finance-read-v2-review.sql`, `docs/sql/institute-teacher-finance-self-read-v2-review.sql`, `docs/sql/institute-teacher-payout-history-self-read-v2-review.sql`
- Signed teacher payout: `docs/sql/institute-teacher-payout-acknowledgement-v2-review.sql`, `docs/sql/institute-teacher-payout-retire-legacy-rpc-v2-review.sql`
- Existing-schema reconciliation: `docs/sql/institute-schema-reconciliation-review.md`

## 4. Known superseded or non-authoritative drafts

Do not concatenate every SQL file blindly. At minimum, review and exclude/replace older definitions where superseded:

- `docs/sql/institute-registration-review.sql` — earlier field/model assumptions conflict with the verified live application columns and canonical four-type membership direction.
- `docs/sql/institute-canonical-membership-proposal-review.sql` and `docs/sql/institute-canonical-membership-table-review.sql` — earlier membership proposals; reconcile into the Phase 1 four-type canonical model.
- `docs/sql/institute-attendance-rpcs-review.sql` and `docs/sql/institute-timetable-notes-rpcs-review.sql` — older attendance/timetable shapes superseded by group v2 and audited note-save v2.
- `docs/sql/institute-group-timetable-lifecycle-v2-review.sql` — earlier lifecycle draft superseded by the audit v2 lifecycle implementation.
- `docs/sql/institute-assessments-results-review.sql` and `docs/sql/institute-assessment-result-rpcs-v2-review.sql` — inspect against the group assessment v2 model; do not mix older single-assignment shapes.
- `docs/sql/institute-timetable-attendance-review.sql` — earlier integration draft; use only if a specific still-valid object is identified and reconciled.
- Any duplicate function definition or policy from an older file must be resolved by signature and dependency review, not by file order alone.

This list is a review exclusion guide, not proof that each file is entirely obsolete. Retain any unique required logic only after adapting it to the canonical model.

## 5. Final acceptance test matrix (deferred)

Run only after migration consolidation and explicit owner approval for the isolated test environment:

- Anonymous and unrelated authenticated user.
- Manager.
- Student A and Student B.
- Teacher A and Teacher B, including pending/suspended/archived membership and inactive mapping.
- Guardian A and Guardian B, including pending, verified, revoked and multi-child links.
- Service role / Edge Function provisioning path.
- Cross-role direct REST access and RPC EXECUTE ACL checks.
- Concurrency: application approval, class capacity, teacher/class timetable overlap, guardian link retries/revocation, attendance writes/corrections, receipt posting, payout, expenses, payroll and reversal.
- Accounting: FIFO, rounding, 60/40, credit, opening balance, partial/full reversal, pending settlement, rollback and reconciliation.
- Browser E2E on iPhone and desktop for each released role; session expiry and denied routes.
- Print tests for student receipts and signed teacher payout vouchers on the actual target printer.

## 6. Current release status

Not production-ready. The branch contains UI integrations and review-only SQL, but there is not yet one consolidated migration reconciled against production, no complete isolated test evidence, and the branch remains diverged from `main`.

Latest recorded comparison: branch was 488 commits ahead and 6 behind `main`. The six main-side commits were previously inspected, but a manual conflict-resolved integration remains outstanding. Do not merge blindly.

## 7. Closure sequence

1. Reconcile all SQL artifacts and exact production schema into one dependency-ordered migration candidate.
2. Reconcile every UI RPC call and every grant/policy with that candidate.
3. Complete the remaining design decisions listed above, without inventing payment-provider or notification behavior.
4. Prepare rollback/recovery and file inclusion/exclusion manifests.
5. Review exact migration and test plan with the owner.
6. After explicit approval, run the comprehensive suite in an isolated environment.
7. Resolve failures, rerun, then present exact production migration for separate explicit approval.
8. Only after separate approval, integrate branch divergence, merge, and deploy.


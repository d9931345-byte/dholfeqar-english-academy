# GEEL AL-MUSTAQBAL INSTITUTE — complete portal structure blueprint (2027)

Status: branch-only product and implementation specification. This document does not authorize production SQL, migration execution, tests, merge, or deployment.

## 1. Core boundaries

- Institute membership is for the 2027 academic year and new Institute students only. Existing Academy accounts and records are not automatically enrolled.
- The manager personally approves every student application before membership activation or paid-content access.
- The six academic sections are fixed:
  1. Sixth Preparatory — Scientific — Boys
  2. Sixth Preparatory — Scientific — Girls
  3. Sixth Preparatory — Literary — Boys
  4. Sixth Preparatory — Literary — Girls
  5. Third Intermediate — Boys
  6. Third Intermediate — Girls
- No class/section letter (A/B), class capacity, or class creation workflow is part of registration or student assignment.
- Each student appears once in their academic section roster. Subject assignments are independent.
- A teacher teaches exactly one subject. Multiple active teachers may teach the same subject.
- A student may be assigned to a different teacher for each subject. The manager's confirmed assignment is authoritative; preserve all historical assignment changes.
- The student name accepts three or more whitespace-separated name parts, including compound names. Student and guardian phone numbers must be 11 digits and begin with 07. Username is English. Home address is collected for transport planning.

## 2. Manager portal

### Overview
- Show real manager-scoped counts and finance/academic indicators only after the final read models are deployed.
- Quick links to applications, students, teachers, academic structure, assessments, receipts, expenses/payroll, reports and alerts.
- Never mix simulated finance records with real cash/finance totals.

### Applications
- List new 2027 applications with search and status filters.
- Show identity, contact, home address, stage/branch/gender, requested subjects, requested teachers and payment/deposit evidence only to the manager.
- Approve, reject or request correction with actor, timestamp and reason audit.
- Approval is the only path to active membership and paid access.
- A pending teacher preference is not a confirmed assignment.

### Students and subject allocation
- Six fixed-section filter, search by name/phone, and one row per student.
- Subject columns: Physics, Chemistry, English, Biology, Islamic Education, Mathematics, Arabic.
- Each subject may have multiple teacher subcolumns when multiple active teachers exist for that subject.
- Manager assigns each student to the appropriate teacher column for each selected subject.
- Do not require a class/group identifier.
- Show assignment history, current assignment, status and effective dates. Changing a teacher closes the previous assignment and appends a new record; never overwrite history.
- Subject price is 200,000 IQD. Five subjects represent a total fee basis of 1,000,000 IQD. Monthly instalment amounts are entered manually by the manager; system totals received amounts and computes remaining balance.

### Teachers
- Teacher applications and manager approval.
- Teacher profile, one-subject identity, active/deactivated status, account mapping and credentials provisioning.
- Roster derived only from current confirmed subject assignments.
- Preserve historic assignments, earned allocations, assessments and payouts when a teacher is deactivated. Do not hard-delete a teacher with history.
- Do not show fake teachers or sample identities as available registration options.

### Academic operations
- Maintain the seven subjects and six fixed sections.
- Timetable: date, start/end, subject, assigned teacher, section, room and status; reject teacher/time conflicts and section/time conflicts.
- Attendance: teacher records attendance only for their current assigned subject roster and scheduled session. Manager can correct with mandatory reason and audit.
- Assessments: paper/in-person is the default. Teacher enters attendance and marks after marking paper exams. Online mode is optional. Support draft, publish, close, score, feedback visibility and audited corrections.
- Teacher notes: scoped to currently assigned students, with manager visibility and explicit student/verified-guardian visibility settings.

### Finance, receipts, expenses and payroll
- Record student payments in cash or Mastercard. Mastercard remains a manager-verified external reference; no payment gateway is assumed.
- Manager manually enters each instalment amount. Never assume equal monthly instalments.
- Allocate actual received money to the relevant subject fee items and their confirmed teacher snapshots.
- Teacher share is 60% of actual received allocations for that teacher's subject; Institute share is 40%. Unpaid subjects create no earned share.
- Institute expenses are deducted from the Institute's 40% only.
- Corrections are append-only, manager-authorized, reasoned and audited; never delete posted receipts, expenses, payouts, payroll or ledger events.
- Teacher payout must use a two-stage paper acknowledgement: prepare a numbered draft voucher, print it, obtain the teacher's handwritten signature and actual receipt date, then manager confirms. Only confirmation posts the payout and ledger movement. Reprints retain the same voucher number and show cancelled/paid state.
- Employee payroll is separate from teacher 60/40 earnings. Preserve historical salary snapshots. Default teacher salary setting, where applicable, is 250,000 IQD and manager-adjustable; do not rewrite prior periods.

### Reports and alerts
- Reports: student balances, received instalments, allocations by subject/teacher, Institute 40% share, expenses, teacher earnings/payouts, payroll and attendance/assessment summaries.
- Alerts: absences, low marks, pending applications, unpaid/overdue instalments and important manager notices. Deliver only to the relevant student and verified guardian; never expose unrelated records.
- All reports must use bounded, role-scoped read RPCs and clear academic/financial period boundaries.

## 3. Teacher portal

- Secure teacher login and required first-login password change.
- Identity and exactly one teaching subject.
- Current assigned student roster only, grouped by the six fixed sections; no home address or guardian contact data.
- Timetable for the teacher's assigned sessions.
- Attendance marking and reasoned correction of existing records.
- Paper assessment entry as default, optional online assessment, score entry and feedback.
- Teacher notes with controlled visibility.
- Self-only finance: earned 60% from actual received subject allocations, paid amounts, remaining amounts and payout history.
- Print/review signed payout voucher details where relevant; manager confirmation remains required before a payout is posted.
- No access to other teachers' students, finance, applications, guardian data or manager-only records.

## 4. Student portal

- Student sees only their own approved 2027 Institute membership.
- Profile: name, stage, branch where applicable, gender, school and approved subjects/teachers. Do not expose home address or guardian phone to teachers or other students.
- Subjects and teacher names reflect manager-confirmed assignments only.
- Timetable, attendance history, published marks/results and visible teacher notes.
- Finance: own fee basis, manually entered instalments, received total and remaining balance; own receipts only.
- Institute paid content is available only after manager approval and active membership.
- Existing Academy access remains logically separate; any shared content entitlement must be explicit and must not alter Academy student records.

## 5. Parent/guardian portal

- Separate guardian identity and guardian membership.
- Manager verifies every guardian-to-child link. Pending or revoked links expose no child data.
- One guardian may have multiple verified children; a child may have multiple verified guardians when manager-approved.
- Guardian dashboard lists only verified linked children and requires selecting a child for child-specific details.
- Per child: timetable, attendance, published results, visible teacher notes, fee summary and receipts.
- Guardian cannot view another student's information, teacher earnings, Institute cash, expenses, payroll or manager audit records.
- Link requests, verification, rejection and revocation must be audited.

## 6. Security and data rules

- Enforce authorization in database functions and RLS, not only by hiding UI.
- SECURITY DEFINER functions require fixed search_path, explicit role checks, minimal EXECUTE grants and bounded results.
- Student A cannot read Student B. Teacher A cannot read Teacher B's roster or finance. Guardian A cannot read unlinked or revoked children. Only the manager can access applications and manager-wide finance.
- Never trust client-supplied student, teacher, guardian or manager IDs where identity can be derived from auth.uid().
- Do not put secrets or service-role keys in browser code.
- Preserve audit trails for approvals, assignments, attendance corrections, grades, financial events and guardian links.
- Test with isolated synthetic fixtures only during the agreed final test phase; clean test data after each section. Keep manager identity and base settings.

## 7. Build order and release gates

1. Consolidate canonical database foundation, identities, memberships, teacher-subject mapping, guardian links, RLS and audit.
2. Complete manager applications, teacher management, six-section student roster and subject/teacher allocation.
3. Complete teacher portal: roster, timetable, attendance, assessments, notes and self-finance.
4. Complete student portal: profile, subjects, timetable, attendance, results, notes and own finance.
5. Complete guardian portal: verified links, child switcher, timetable, attendance, results, notes and finance/receipts.
6. Complete finance reconciliation, manual instalments, receipts, 60/40 allocations, expenses, signed teacher payout and payroll.
7. Complete reports, alerts, printer layouts, responsive UI and accessibility.
8. Only after all source and schema work is reviewed: comprehensive isolated role/security/transaction/browser/printer tests, remove test data, manager approval, then consider production migration, merge and deployment.

## 8. Current implementation boundary

The current feature branch contains manager and teacher page shells and some review-only UI/RPC integrations. The repository tree does not currently contain dedicated student or parent portal page files or the review SQL collection referenced in earlier notes. Therefore those portals and the consolidated database foundation must be built before any of these surfaces can be called production-ready. This blueprint is a specification, not evidence that those functions already exist.

# Institute dashboard integration audit — 2027-01-01

Status: read-only source review. No production code, database, or deployment changed.

## Student dashboard (`institute-student.html`)

- Authenticates using the existing Supabase session.
- Attempts to read `public.institute_memberships` for the current user, filtered to approved student memberships.
- Then reads `institute_student_balance_v` and `institute_receipts` using the membership IDs.
- The verified production schema inventory did not include `institute_memberships`. Therefore this dashboard cannot complete the membership lookup against the current production schema and should not be represented as live-ready.
- The finance section is data-driven and does not fabricate amounts; that is good. Keep it gated until the membership and finance views/tables exist and RLS is verified.
- Student profile, subjects, class, attendance, and grades are still static placeholders in the reviewed HTML.

## Guardian dashboard (`institute-parent.html`)

- Explicitly labels itself as an initial interface not connected to the database.
- Child list and student details are placeholders, not live records.
- Do not enable links or expose student data until guardian memberships, verified guardian links, and RLS policies have passed tests.

## Teacher dashboard (`institute-teacher.html`)

- Uses the platform's existing sign-in session and has a first-login password-change gate.
- The reviewed page has a live roster section but other subject, student count, schedule, attendance, grades, notes, and finance areas remain placeholders.
- Teacher data must be derived through the manager-approved mapping in `institute_teacher_accounts`; never trust a teacher_id supplied by the browser.
- Teachers must not receive table-wide access to `institute_applications`, because it contains guardian phone and home address fields. Provide a minimal student roster projection only.

## Portal (`institute-portal.html`)

- Separates student registration choices and teacher application/login entry points.
- It currently has no parent entry point. Add it only after guardian authentication and verified-link data are implemented; a link to a static placeholder would mislead families.

## Release blockers

1. Canonicalize the membership model to match the live application schema (`student_name`, `stage`, `gender`, `branch`, `subject_choices`).
2. Implement and test manager approval -> exactly one student membership.
3. Implement teacher identity mapping and minimal teacher roster projection.
4. Implement guardian membership and manager-verified links.
5. Implement class/subject assignment with capacity and teacher-stage checks.
6. Implement attendance, grades, timetable, notes, and financial ledgers/receipts with least-privilege RLS.
7. Add automated policy tests for anon, unrelated user, student A/B, teacher A/B, guardian A/B, and manager.
8. Only then connect dashboard modules and deploy.

## Acceptance checks before production

- Student A cannot query Student B's profile, subjects, attendance, grades, balance, or receipts.
- Teacher A can read only current students assigned to Teacher A, and cannot read guardian contacts or home addresses.
- Guardian A can read only children linked by a verified manager-approved link; pending/revoked links expose no student data.
- A manager action is audited and atomic; approval retries do not create duplicate memberships.
- Financial totals are based on immutable actual receipts and approved fee records; no hardcoded estimates.
- No feature branch code is treated as deployed until the production branch and hosting deployment are explicitly confirmed.


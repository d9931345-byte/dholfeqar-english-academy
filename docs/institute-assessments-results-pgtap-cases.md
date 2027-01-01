# Institute assessments and results — pgTAP test plan
Status: specification only; not executed. Use synthetic data in an isolated project.

## Assessments
- Valid assessment type, non-empty title, positive maximum score, and optional weight in (0,100].
- Only manager or teacher owning the active subject assignment can create/edit.
- Assessment class, subject, year, and assignment must agree.
- Published state requires timestamp; student cannot mutate assessment state.

## Results
- One result per student/assessment.
- Student must have approved membership and active class placement on assessment date.
- Score must be between zero and assessment maximum.
- Graded requires score, grader and timestamp; pending/absent/excused have no score.
- Grader identity is derived from auth.uid(), never client-supplied.
- Closed/cancelled assessment rejects grading except audited manager reopen.
- Retry is idempotent.

## Privacy and publication
- Draft results are hidden from students and guardians.
- Student reads own results; guardian only verified active linked children.
- Teacher reads only own assigned subject/class results; manager reads all.
- Unrelated users and anon read no private results.
- Teacher cannot access guardian, address, or financial information.

## Corrections and reports
- Corrections require authorization and a reason; old/new values are audited atomically.
- No hard deletion of published results; use audited correction/cancellation.
- Percentages and weighted totals are derived from eligible published results.
- Missing, absent, excused and cancelled assessments are distinguished, not silently scored zero.
- No final-grade calculation until manager-approved grading policy is specified.

## Release gate
Implement and pass executable pgTAP tests in isolation. Review cross-table score bounds,
date-aware assignments, publication rules, RPC ACL/search_path, and role isolation.
SQL is review-only and has not been executed.

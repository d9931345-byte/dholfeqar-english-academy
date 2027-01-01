# Institute membership pgTAP test plan

Date: 2027-01-01
Status: test specification only. Not executed.

## Scope

Test the proposed canonical membership model and later guardian, assignment, attendance, grade, and finance policies in an isolated Supabase test project. Do not use production student or guardian data.

## Synthetic identities

Create distinct test identities for manager, two students, two teachers, two guardians, an unrelated user, and anon. Seed two academic years, pending/approved/rejected applications, two teacher records, active/inactive teacher-account mappings, and guardian links. Use synthetic values only.

## Membership table assertions

1. Student membership requires one application; teacher membership requires one teacher record; guardian/employee require neither source link.
2. Duplicate (user, academic year, membership type) is rejected.
3. An application cannot be linked to multiple student memberships.
4. A teacher cannot have duplicate teacher membership in the same academic year.
5. Approved status requires approved_by and approved_at; every non-approved status requires both to be null.
6. Suspended or archived membership grants no dashboard access.
7. Student application user_id and academic_year must exactly match membership values; reject mismatches.
8. Teacher membership user_id must match the active institute_teacher_accounts mapping for that teacher_id; reject inactive/missing mappings, mismatched users, and inactive teacher records. An Auth user may have at most one active teacher mapping because each teacher account represents one subject.
9. A non-manager cannot insert, update, approve, suspend, archive, or delete membership rows.
10. Cross-table checks are performed in manager-only RPCs, not falsely treated as table CHECK constraints.

## Role isolation assertions

- Manager can read all memberships and use manager workflows.
- Student A can read only their own permitted membership, not Student B.
- Teacher A can read their own approved teacher membership and only current assigned student roster projections.
- Teacher A cannot read application rows, home addresses, guardian phones, balances, or receipts.
- Guardian A can read only verified links for their own membership and permitted child data.
- Guardian B cannot enumerate Guardian A's children.
- Unrelated authenticated user sees no Institute private data.
- Anonymous cannot read private membership data or execute manager RPCs.

## Approval workflow assertions

- Only a pending application can be approved.
- Approval updates the existing application and creates exactly one student membership atomically.
- Concurrent approval attempts create exactly one membership.
- A retry after success returns the same membership id without duplication.
- Rejected applications cannot be approved by the normal approval RPC.
- Applicant cannot directly change status, reviewer, reviewed timestamp, or manager note.
- RPC derives manager identity from auth.uid(); it never trusts a client-supplied user id.
- If membership creation fails, application approval rolls back in the same transaction.
- Approval rejects any pre-existing conflicting membership and reports it for manager review.

## Guardian link assertions

- Only a manager can create, verify, or revoke links.
- Both linked memberships must be approved and belong to the same academic year.
- Guardian membership type is guardian; child membership type is student.
- Self-links and duplicate pairs are rejected.
- Guardian and student see only verified links that directly involve their own membership.
- Revocation immediately removes access to child data.
- A user cannot promote a pending link to verified by editing their own row.

## Teacher assignment assertions

- Teacher cannot create or modify own account mapping or assignments.
- Teacher A sees only active assignments mapped to teacher_a.
- Teacher B cannot read Teacher A's assignments or students.
- Inactive mappings and ended/paused assignments return no roster.
- Teacher roster projection excludes home_address, guardian_phone, payment status, balance, and receipt identifiers.

## Finance and academic record assertions (future tables)

- Student sees own attendance, grades, ledger entries, and receipts only.
- Guardian sees permitted child records only through verified active link.
- Teacher sees only assigned student attendance/grade fields needed for teaching; no finance.
- Manager sees all operational records.
- Ledger entries are append-only or corrected through audited reversal records; teacher 60% / institute 40% calculation is reproducible from actual received payments, and institute expenses do not reduce teacher share.

## Execution gate

Implement pgTAP or equivalent and run successfully in an isolated test environment before production migration review. No test is marked passed by this document.


## Canonical membership SQL review additions

The new review artifact
`docs/sql/institute-canonical-membership-table-review.sql` must be tested
for these additional cases in the isolated database:

11. A student membership with no application_id is rejected.
12. A teacher membership with no teacher_id is rejected.
13. Guardian and employee memberships cannot carry application_id or teacher_id.
14. A second membership for the same application is rejected.
15. A second teacher membership for the same teacher and academic year is rejected.
16. A teacher can have a membership in a later academic year without violating
    the teacher/year uniqueness rule.
17. Authenticated users cannot INSERT, UPDATE, or DELETE membership rows directly.
18. The user's own membership SELECT works, but another user's membership is
    hidden; manager SELECT can read all.
19. Every non-approved status requires null approval metadata; approved rows
    require both approved_by and approved_at.
20. The student approval RPC inserts an approved student membership using the
    exact proposed schema and rolls back the application update if insertion fails.

The review SQL ends in ROLLBACK and is not itself a passed test. No test has
been run against production.


## Teacher account cardinality and lifecycle tests

21. Every teacher application contains exactly one valid subject; zero or multiple subjects are rejected server-side.
22. Approval provisions exactly one institute_teachers row for the selected subject and exactly one active teacher-account mapping for the created Auth user.
23. A second active mapping for the same Auth user is rejected, including when attempted through the manager linking RPC.
24. The same teacher_id cannot have more than one mapping row, including inactive history, under the existing production UNIQUE constraint.
25. A manager linking a teacher record already represented by an inactive mapping is rejected by the simple link RPC; no silent remapping occurs.
26. A student may have different teachers across different subjects; the one-subject rule applies to each teacher account, not to the student's subject selections.
27. Manager deactivation/reactivation uses the dedicated RPC, never a direct table UPDATE; each actual state transition appends exactly one audit event with mapping_id, teacher_id, user_id, manager, old/new state, and timestamp.
28. Reactivation fails safely if the teacher record is inactive or the Auth user already has another active mapping; a failed transition creates no audit event.
29. Repeating the same status is idempotent and creates no duplicate audit event.
30. No authenticated client can insert, update, or delete audit events directly; non-managers cannot call the status RPC.
31. Reassignment to a different Auth user remains unsupported until a separate audited manager-only workflow is reviewed.
32. Teacher roster access is evaluated per mapped teacher_id and subject, not merely by student or class.


## Teacher provisioning failure-path tests (review addition)

33. Approval finalization must update exactly one row still in `provisioning`; a zero-row result is treated as failure and must never return success or disclose temporary credentials.
34. If the final approval update returns an error with an uncertain commit outcome, the function preserves provisioned Auth/teacher/mapping/login records and leaves the application for manager reconciliation; it must not blindly delete a possibly approved account.
35. If a provisioning step fails before approval finalization, cleanup is attempted for login mapping, teacher-account mapping, teacher record, and Auth user; every cleanup error is logged and surfaced as a manager-reconciliation state.
36. If any cleanup step fails, the application remains `provisioning` with an explicit manager-review note; it must not be reset to `pending` where a retry could create duplicate/orphan records.
37. If cleanup fully succeeds, the application returns to `pending` and no temporary password is returned.
38. A username collision or Auth email collision does not create a teacher record or active mapping.
39. Concurrent approval requests for the same application: only one request can claim `pending -> provisioning`; the other receives conflict and provisions nothing.
40. A teacher password change requires a valid authenticated teacher token, `account_type=institute_teacher`, and an active mapping; it clears `must_change_password` only after a successful Auth password update.
41. The teacher account cannot read or change any other teacher's mapping, application, roster, or private student/guardian fields.

These are test requirements only. They have not been executed; do not interpret source review as passing tests.

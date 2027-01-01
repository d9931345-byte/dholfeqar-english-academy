# Institute membership pgTAP test plan

Date: 2027-01-01
Status: test specification only. Not executed.

## Scope

Test the proposed canonical membership model and later guardian, assignment, attendance, grade, and finance policies in an isolated Supabase test project. Do not use production student or guardian data.

## Synthetic identities

Create these test identities with distinct UUIDs:
- manager
- student_a
- student_b
- teacher_a
- teacher_b
- guardian_a
- guardian_b
- unrelated_user
- anonymous role

Create synthetic memberships for two academic years and seed approved/rejected applications, two teachers, active/inactive teacher mappings, and guardian links. Never copy real personal information into fixtures.

## Membership table assertions

1. A student membership must reference exactly one application; teacher, guardian, and employee memberships must not reference a student application.
2. A teacher membership must reference one existing teacher record; non-teacher memberships must not reference a teacher record.
3. Duplicate (user, academic year, membership type) is rejected.
4. A student application cannot be linked to multiple student memberships.
5. A teacher cannot have duplicate teacher membership in the same academic year.
6. Approved status requires both approved_by and approved_at.
7. A suspended or archived membership does not authorize dashboard data access.
8. Application user_id and academic_year must match the student membership. This cross-table invariant must be enforced in the approval RPC/trigger, not assumed from the table CHECK constraint.
9. Teacher membership user_id must match the active existing teacher-account mapping. Enforce in a manager workflow and test conflicting mappings.
10. A non-manager cannot insert, update, approve, suspend, archive, or delete a membership.

## Role isolation assertions

- Manager can read all memberships and use approved manager workflows.
- Student A can read their own approved membership only, not Student B.
- Teacher A can read their own approved teacher membership and only current assigned student roster projections.
- Teacher A cannot read application rows, home addresses, guardian phones, student balances, or receipts.
- Guardian A can read only verified guardian links for their own membership and the permitted child data behind those links.
- Guardian B cannot enumerate Guardian A's children.
- Unrelated authenticated user sees no Institute private data.
- Anonymous cannot read private membership data or execute manager RPCs.

## Approval workflow assertions

- Only a pending application can be approved.
- Approval updates the existing application row and creates the membership atomically.
- Concurrent approval attempts create exactly one membership.
- A retry after a successful approval returns the same membership id without duplicate rows.
- Rejected applications cannot be approved by the normal approval RPC.
- Applicant cannot modify status, reviewer, reviewed timestamp, or manager note directly.
- Approval RPC checks manager identity from auth.uid() and does not trust client-supplied user IDs.

## Guardian link assertions

- Only a manager can create, verify, or revoke links.
- Both linked memberships must be approved and belong to the same academic year.
- Guardian membership must have type guardian; child membership must have type student.
- Self-links and duplicate pairs are rejected.
- Guardian and student see only verified links that directly involve their own membership.
- Revoking a link immediately removes access to child data.
- A user cannot turn a pending link into verified by editing their own row.

## Teacher assignment assertions

- Teacher cannot create or modify own account mapping or assignments.
- Teacher A sees only active assignments mapped to teacher_a.
- Teacher B cannot read Teacher A's assignments or students.
- Inactive mappings and ended/paused assignments return no roster.
- Teacher roster projection contains only the minimum teaching fields. Explicitly assert that home_address, guardian_phone, payment status, balance, and receipt identifiers are absent.

## Finance and academic record assertions (future tables)

- Student sees own attendance, grades, ledger entries, and receipts only.
- Guardian sees permitted child attendance/grades/receipts only through verified active link.
- Teacher sees only assigned student attendance/grade fields needed for teaching; no finance.
- Manager sees all operational records.
- Ledger entries are append-only or corrected through audited reversal records; teacher 60% / institute 40% calculation is reproducible from actual received payments, and institute expenses do not reduce teacher share.

## Execution gate

The suite must be implemented with pgTAP or equivalent and run successfully in an isolated test environment before production migration review. No test is marked passed by this document.

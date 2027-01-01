# Teacher roster projection — acceptance test plan

Status: REVIEW ONLY. These tests require a non-production Supabase environment with separate authenticated identities.

## Test identities and fixtures
- Institute manager account.
- Teacher A and Teacher B, each mapped to a different active `institute_teachers.id`.
- One student with an approved application and approved institute membership.
- One pending application that has no membership.
- Two active subjects and valid teacher-subject combinations.

## Required tests

1. **Automatic appearance:** Manager approves and allocates a student to Teacher A for English. After the transaction commits, the student appears in Teacher A's English roster without teacher-side entry.
2. **Per-subject separation:** The same student is allocated to Teacher B for Mathematics. The student appears in both teachers' respective subject rosters, never under the wrong subject.
3. **Pending isolation:** A pending or rejected application never appears in either teacher's roster.
4. **Teacher isolation:** Teacher A cannot read Teacher B's roster, even when filtering by Teacher B's ID or a known assignment ID.
5. **No identity spoofing:** A browser-supplied teacher ID cannot change the identity used by the RLS policy.
6. **Reassignment:** Manager transfers the student's English assignment from Teacher A to Teacher B. The current roster row disappears for A and appears for B; historical assignment rows remain unchanged.
7. **Class update:** Manager moves the student to another class. The current roster's class label updates automatically.
8. **Inactive assignment:** Paused, completed, cancelled, and historical assignments do not appear as current roster rows.
9. **Data minimization:** Teacher roster results contain no student phone, guardian name/phone, home address, manager note, or financial fields.
10. **Trigger rollback:** If an assignment transaction fails, no partial roster projection is left behind.
11. **Delete/update handling:** Assignment deletion and membership reassignment refresh both affected membership projections.
12. **Unaffiliated account:** A normal authenticated user with no active teacher mapping sees zero roster rows.

## Release gates
- Verify the owner and execution privileges of trigger functions.
- Verify RLS and grants on every dependency table.
- Run tests with separate real test accounts, not a manager session impersonating teachers.
- Confirm no existing academy table, policy, or `profiles.role` value was changed.
- Do not connect the teacher dashboard or deploy until all tests pass and the manager explicitly approves production migration.

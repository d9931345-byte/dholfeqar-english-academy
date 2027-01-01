# Institute production access-policy audit

Date: 2027-01-01
Environment: production Supabase project `zgaedqrrbneesvlsuylp`
Scope: read-only inspection only. No schema, row, policy, grant, or application data was changed.

## Verified production state

### Identity and application tables
- `institute_admins` has a primary key on `user_id`, references `auth.users(id)`, and currently exposes an authenticated SELECT policy limited to the caller's own row.
- `institute_applications` has the existing stage/gender/branch/phone/name/address/subject constraints. Its pending-application uniqueness index was recorded in the earlier index audit; do not add a duplicate index.
- Application policies currently allow:
  - authenticated applicants to insert only their own pending application with review fields empty;
  - applicants to select their own application and institute managers to select all;
  - managers to update applications, with review-state checks.
- Because the application row includes guardian phone and home address, it must not be exposed as the teacher roster source. Teacher views must use a narrow projection containing only the fields needed for teaching.
- `institute_teacher_applications` has RLS enabled but no policy was returned for it in `pg_policies`. Treat it as inaccessible to ordinary API roles until a deliberate manager/applicant policy is designed and tested. Do not weaken RLS just to make the current UI display records.

### Teacher identity
- `institute_teacher_accounts` exists in production, has a unique constraint on `teacher_id`, and references both `institute_teachers` and `auth.users`.
- Current policies allow manager SELECT and active account owner SELECT. No client INSERT/UPDATE/DELETE policy was found.
- Read-only aggregate check returned zero rows in `institute_teacher_accounts` at inspection time. Therefore there are no existing mappings to reconcile, but the table must still be reused rather than recreated.
- `institute_teacher_logins` has RLS enabled and no policy was returned for it. Keep it closed to client roles unless a reviewed flow needs access.

### Manager helper
- `public.is_institute_admin()` is a SQL, STABLE, invoker-security function with an empty search_path.
- Its ACL grants EXECUTE to `authenticated` (and owner postgres). Its body checks the caller's `auth.uid()` against `institute_admins`.
- Do not convert it to SECURITY DEFINER or change its grants as part of the membership work without a separate threat review.

### Canonical membership
- No production `institute_memberships` table was present in the schema inventory.
- The canonical membership design remains a proposed additive design only. It must be introduced once, after reconciling the live application and teacher-account schemas. Do not run either conflicting membership SQL draft.

## Security test matrix required before release

Run against a disposable test environment or within a transaction that is fully rolled back. Use synthetic identities and records only.

| Actor | Expected access |
|---|---|
| Anonymous visitor | No private institute rows; public application form may submit only through its explicitly supported authenticated flow |
| Manager | Full institute operational scope, including applications, memberships, teacher roster, finance, attendance, and guardian links |
| Student A | Own approved membership and own academic/financial records only |
| Student B | Own records only; cannot read Student A's application, membership, balance, receipt, attendance, or grades |
| Teacher A | Own teacher identity, assigned subjects/classes, and minimal roster for currently assigned students only |
| Teacher B | Cannot read Teacher A's roster, students, assignments, or financial records |
| Guardian A | Only children linked by a manager-verified active guardian link; no unrelated students |
| Guardian B | Cannot enumerate or read Guardian A's children or any unrelated student |
| Unrelated authenticated user | No institute records unless explicitly enrolled/linked/assigned |

Required negative assertions:
1. Student cannot read another student's application, membership, receipts, balance, attendance, grades, or lesson progress.
2. Teacher cannot read guardian phone, home address, payment records, or unassigned students.
3. Guardian cannot self-create or self-approve a child link.
4. Applicant cannot change their own application status or manager review fields.
5. Teacher cannot self-assign an account or expand their own subject/class assignments.
6. Non-manager cannot create or modify memberships, teacher mappings, guardian links, finance records, or manager records.
7. Inactive/suspended/archived memberships and teacher mappings confer no operational access.
8. Anonymous and authenticated non-member roles cannot use broad SECURITY DEFINER functions to bypass the row policies.

## Release blockers / next work

1. Inspect and record the exact column definitions, constraints, grants, and policies for all institute academic, attendance, finance, receipt, guardian-link, and teacher-roster objects before writing policy SQL.
2. Design one canonical membership table and a manager-only provisioning/approval RPC, retaining existing application field names and existing teacher identity tables.
3. Add a minimal teacher roster view that excludes guardian phone and home address.
4. Add pgTAP or equivalent tests for every positive and negative assertion above.
5. Only after review, propose one migration and obtain explicit approval before any production DDL or deployment.

## Change boundary

This document records observations and test requirements only. It does not certify the dashboards as production-ready, and it does not authorize or perform production changes.

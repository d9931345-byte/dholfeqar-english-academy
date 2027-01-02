# Institute public registration backend contract and safety gate — 2027-01-03

## Evidence reviewed

- `institute-register.html` on `institute-structure-2027` (full file read).
- `supabase/functions/student-auth/index.ts` on `institute-structure-2027` (full file read).
- Complete tracked `supabase/functions/` and `supabase/migrations/` tree on `institute-structure-2027`.

Tracked Edge Functions are only `student-auth` and `send-push-notification`. There is no tracked `institute-student-registration` Edge Function. The public form calls it at `/functions/v1/institute-student-registration`, but currently returns before making that request whenever one or more subjects are selected. The current stop is therefore an intentional fail-closed guard and must remain.

## Exact form payload currently assembled

Before the stop, the browser prepares:
- `student_name`, `student_phone`, `school_name`
- `stage` (`sixth_preparatory` or `third_intermediate`)
- `gender` (`boys` or `girls`)
- `branch` (required for sixth; `scientific` or `literary`)
- `home_address`
- `guardian_name`, `guardian_phone`
- `subject_choices`: selected subject objects shaped as `{ subject, teacher_name: null }`
- `deposit_amount_iqd`, `payment_method` (`cash` or `mastercard`), `transfer_reference` (nullable)

Client validation currently checks two or more whitespace-separated name parts, student and guardian phones exactly 11 digits beginning with 07, at least one subject, and a transfer reference for Mastercard. The selected subjects have no teacher IDs because the secured authoritative teacher directory does not exist.

## Important distinction from the existing Academy student-auth function

The existing `student-auth` function is an Academy account registration/login service, not an Institute intake endpoint. Its `register` and `register_email` actions create Auth users and set `profiles.approval_status = 'approved'`. It enforces a four-part name and its own Academy grade values. Reusing it for Institute intake would violate the agreed Institute flow (two or more names, Institute-specific stage/branch/gender/address/guardian/subject preferences, and personal manager approval before membership or paid access).

The existing password-change action also explicitly requires `profiles.role === 'student'`; it does not establish a teacher first-login password-change contract. Do not assume teacher credentials can use that flow.

## Unresolved dependencies and risks

1. No tracked implementation exists for `institute-student-registration`.
2. No authoritative secured teacher directory is available to populate teacher IDs at application time.
3. The public form's deposit lookup calls `institute_get_registration_deposit_v1`; tracked SQL inventory previously found no matching definition. A fallback amount of 100,000 is displayed if lookup fails, but the browser cannot establish that this is the current manager-approved amount.
4. The form contains a hardcoded Mastercard destination `5931426612`. It has not been verified as an approved current destination. Do not treat it as authoritative or change it without manager confirmation.
5. A public request must not create an Auth account, Institute membership, active paid access, or final teacher assignment. It should create a pending intake record only, with server-side validation and abuse controls.
6. Manager acceptance of an intake request must remain distinct from account provisioning. The user explicitly requires personal manager approval before membership activation and paid content access.
7. The server must validate the exact six fixed sections, 2027 cohort, allowed subject catalog, one-subject-per-teacher constraints, phone/name/address lengths, deposit/payment fields and duplicate/idempotency rules. The client payload is untrusted.
8. Cash and Mastercard evidence must be recorded as payment claims only until the manager verifies receipt/settlement. A client-provided transfer reference is not proof of payment.
9. The manager's teacher choice is final. A student's preference may be stored as a request, never auto-applied as an assignment.
10. No end-to-end isolated test exists for duplicate submissions, rate limiting, malicious payloads, pending/accepted/rejected lifecycle, or manager-only approval.

## Decision

Keep the public registration form blocked. Do not route Institute applications through `student-auth`, do not invent an Edge Function against unverified tables, and do not enable the hardcoded Mastercard destination. Next implementation prerequisite is to verify the live/read-only schema for the Institute intake and teacher application tables, define an isolated test schema and then implement the pending-only intake endpoint with manager approval separated from account creation.

No production SQL, Auth writes, migrations, live account changes, or deployment were performed in this review.

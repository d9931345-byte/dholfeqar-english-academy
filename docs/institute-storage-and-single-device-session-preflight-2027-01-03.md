# Institute Storage and Single-Device Session Security Preflight
Date: 2027-01-03
Scope: read-only inspection of the live Supabase project and current Edge Function source. No SQL writes, policy changes, file reads/downloads, account changes, or deployments were performed.

## Storage inventory

Live buckets:
- `course-videos`: private.
- `payment-receipts`: private.
- `academy-files`: private; 20 MiB limit; PDF, JPEG, PNG, and WebP allowlist.

RLS is enabled on `storage.objects` and `storage.buckets`.

Observed `storage.objects` policies:
- `academy-files`: authenticated Academy admins can insert/update/delete. Approved students with active, date-valid enrollment can read course-folder files only when `student_active_sessions` matches their JWT `session_id`. A separate public read policy permits any visitor to read objects under the `library` prefix. Treat all objects placed under that prefix as intentionally public.
- `course-videos`: admins manage; approved students with active, date-valid enrollment can read UUID course-folder objects only while their active session record matches the JWT session ID.
- `payment-receipts`: authenticated users can upload only under a first-level folder equal to their own auth UID. Admins can read. No student-own SELECT policy was observed, and no update/delete policy was observed.

Implications / gaps:
1. Student-uploaded payment receipts appear not readable by the uploading student through Storage RLS; verify whether the UI depends on a signed URL or another manager-mediated flow before changing this.
2. No Institute-specific storage bucket or Institute teacher/student/guardian receipt policy was observed. Do not place Institute teacher signed payout vouchers or student records into Academy buckets without a separately approved design.
3. Public `academy-files/library/*` is a deliberate public-read surface; verify that private or paid materials cannot be uploaded beneath this prefix.
4. Existing upload policies should be reviewed for path validation, MIME/size enforcement, upsert requirements, and safe filename conventions. No files were enumerated or downloaded.

## Active-device / session enforcement

A live `public.student_active_sessions` table exists with:
- `user_id uuid NOT NULL`
- `session_id uuid NOT NULL`
- `updated_at timestamptz NOT NULL`

Its only observed RLS policy is authenticated SELECT of the caller's own row. No direct client INSERT/UPDATE/DELETE policy was observed.

The live `student-auth` Edge Function (active, version 19, verify_jwt=true) contains `syncStudentActiveSession`:
- After password login, it checks that the profile is an approved student and has at least one currently active Academy enrollment.
- It extracts the new Supabase Auth `session_id` from the access token and upserts one row per `user_id`, replacing the prior session ID.
- If the profile is not an approved student or has no active enrollment, it deletes that user's active-session row.
- Logout deletes the row only when both user ID and session ID match.
- The observed Storage read policies for course files/videos enforce a match between this table's session ID and the caller JWT session ID.

Assessment:
- There is an existing one-current-session gate for enrolled, approved Academy students on the paths whose RLS explicitly checks this table (notably course-file/video reads). This is not proof that all student actions or the whole Institute portal are device-bound.
- The login upsert is a last-writer-wins replacement; simultaneous logins can race. Test this with two independent sessions before describing the behavior as a strict atomic single-device lock.
- The helper is scoped to Academy student role plus active Academy enrollment. It does not establish Institute 2027 student or Institute teacher device enforcement. Teacher login returns a session without calling this helper.
- The database row tracks an Auth session ID, not a physical device identity or fingerprint. The accurate product description is one active authenticated session, not a cryptographically proven single physical device.
- Revoking/deleting a user or signing out in the client alone should not be assumed to invalidate all already-issued access tokens. Sensitive operations need explicit session validation or reliable revocation semantics.

## Recommended next checks (read-only first)
1. Trace every frontend upload/download call for `payment-receipts`, `academy-files`, and `course-videos`; identify any signed URL flow and confirm expected student receipt visibility.
2. Map every sensitive Academy and Institute RPC/API path to whether it checks the current `session_id`; do not broaden the existing helper blindly.
3. Design a separate Institute 2027 session policy covering student and teacher accounts, including atomic login replacement, logout, account disablement, token refresh, and stale-session handling. Keep Academy and Institute roles/eligibility separate.
4. Define dedicated private storage paths/buckets and scoped policies for Institute student payment proofs and teacher signed payout vouchers. Parent access must remain limited to verified linked children; no parent policy was observed in this storage inventory.
5. Only after source review and a test matrix, prepare proposed migrations for approval. No production changes are authorized by this report.

## Safety statement
This is a preflight report, not an implemented fix. Live Supabase was inspected read-only. No policies, buckets, records, Edge Functions, users, or files were modified.

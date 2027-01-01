# Independent teacher application and access

Status: branch implementation + review-only database design. The form and manager UI call the new Edge Function source, but the function and SQL are not deployed; therefore no live requests are being stored. No production database changes.

## Confirmed product decisions

- The teacher entry points live inside the **GEEL AL-MUSTAQBAL INSTITUTE** portal, not the academy's general student registration.
- The institute portal exposes two distinct actions: **تسجيل مدرس** and **دخول المدرسين**.
- The teacher application is a guest flow. A teacher does not have to create or use an academy student account to apply.
- The same person, الأستاذ ذوالفقار, is both academy director and institute director. The existing institute manager authorization remains the authority for institute approvals; it is not inferred merely from academy role.
- Every teacher application remains pending until the manager approves it.
- Only after approval is an independent teacher authentication identity provisioned and linked to the institute teacher record.
- Teacher access is granted by the institute-specific active mapping, not by `profiles.role`, academy student approval, or client-supplied teacher IDs.
- Academy and institute identities, memberships, data, and permissions remain separate.

## Intended workflow

1. Visitor opens the institute portal.
2. Visitor chooses **تسجيل مدرس** and submits full name, phone, subjects, stages, experience, and optional note.
3. A restricted server endpoint validates and stores a pending teacher application. Public submission must not allow approval, account creation, or teacher mapping.
4. The institute manager reviews the request and approves or rejects it.
5. On approval, the manager chooses a unique English username. A trusted server-side process provisions an independent Supabase Auth identity, creates one teacher record per approved subject, and links all subject records to the same teacher identity.
6. The manager receives a one-time temporary password in the authenticated manager screen and privately delivers the username/password to the teacher, who must change it after first login. The temporary password is not stored in the database or logs.
7. Teacher login checks the active institute mapping and active teacher record server-side. The teacher dashboard then loads only the teacher's own roster.

## Critical architecture correction

The current review-stage teacher login implementation looks up the teacher username in `profiles`. That is not sufficient for the newly confirmed guest-registration flow because teachers must not be created as approved academy students merely to obtain a username.

The branch now includes a review-only institute-specific identity lookup table keyed by Auth user ID and a normalized unique username, plus subject-specific teacher mappings.
- Keep passwords exclusively in Supabase Auth; never store plaintext or reversible passwords in institute tables.
- Use a trusted Edge Function for account provisioning and username-to-Auth identity resolution.
- Ensure the teacher identity cannot inherit academy student privileges. Do not add `profiles.role='teacher'`, do not relax academy RLS, and do not create an approved student profile as a shortcut.
- Ensure manager approval, Auth provisioning, teacher mapping, and teacher activation are safely coordinated and recoverable if any step fails.
- Rate-limit teacher login and application submission, validate input server-side, and avoid revealing whether a username or account exists.
- The manager dashboard now contains the pending teacher applications list and approve/reject actions; they become operational only after the SQL and Edge Function are deployed.
- The manager remains the single authorized person for both academy and institute administration, while the two authorization domains remain technically separate.

## Current branch implementation

- `institute-portal.html` now shows **تسجيل مدرس** and **دخول المدرسين** inside the institute portal.
- `institute-teacher-application.html` submits guest applications to `institute-teacher-requests` and displays the request result. The Edge Function is branch source only and is not deployed.
- `supabase/functions/institute-teacher-requests/index.ts` validates/rate-limits guest submissions and restricts listing/review/provisioning to the manager.
- `supabase/functions/student-auth/index.ts` resolves teacher login through `institute_teacher_logins`, not `profiles`.
- `docs/sql/institute-independent-teacher-registration-review.sql` adds the dedicated teacher identity schema and changes the Auth trigger to skip profile creation only for server-controlled teacher `app_metadata`.
- The manager dashboard calls the Edge Function for teacher request review. It returns the temporary password once after successful provisioning.
- Existing student application remains separate and unchanged.

## Release boundary

Do not claim teacher registration is live. Do not apply database migrations, provision Auth users, deploy Edge Functions, merge to main, or publish to production until the separate identity design, RLS, manager approval workflow, and end-to-end security tests are reviewed and explicitly approved.

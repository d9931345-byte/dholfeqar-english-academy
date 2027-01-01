# Independent teacher application and access

Status: UI prototype + implementation contract. No teacher application is submitted or stored yet. No production database changes.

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
5. On approval, a trusted server-side process provisions an independent Supabase Auth identity, securely sends an invitation/password-setup link, creates/activates the teacher-account mapping, and links the identity to the teacher record.
6. The teacher chooses a password through the secure Auth flow and uses **دخول المدرسين** from the institute portal.
7. Teacher login checks the active institute mapping and active teacher record server-side. The teacher dashboard then loads only the teacher's own roster.

## Critical architecture correction

The current review-stage teacher login implementation looks up the teacher username in `profiles`. That is not sufficient for the newly confirmed guest-registration flow because teachers must not be created as approved academy students merely to obtain a username.

Before enabling real registration/login:
- Design an institute-specific identity lookup (for example, an institute teacher account table keyed by Auth user ID and a normalized unique username, with email lookup performed only server-side).
- Keep passwords exclusively in Supabase Auth; never store plaintext or reversible passwords in institute tables.
- Use a trusted Edge Function for account provisioning and username-to-Auth identity resolution.
- Ensure the teacher identity cannot inherit academy student privileges. Do not add `profiles.role='teacher'`, do not relax academy RLS, and do not create an approved student profile as a shortcut.
- Ensure manager approval, Auth provisioning, teacher mapping, and teacher activation are safely coordinated and recoverable if any step fails.
- Rate-limit teacher login and application submission, validate input server-side, and avoid revealing whether a username or account exists.
- The manager dashboard must show pending teacher applications with approve/reject actions and audit metadata.
- The manager remains the single authorized person for both academy and institute administration, while the two authorization domains remain technically separate.

## Current branch implementation

- `institute-portal.html` now shows **تسجيل مدرس** and **دخول المدرسين** inside the institute portal.
- `institute-teacher-application.html` is a visual form prototype. Its submit control is deliberately disabled because the secure application endpoint and production table do not exist yet.
- `institute-teacher.html` contains the review-stage teacher login/dashboard; its current profile-based username lookup must be redesigned before production use.
- Existing student application remains separate and unchanged.

## Release boundary

Do not claim teacher registration is live. Do not apply database migrations, provision Auth users, deploy Edge Functions, merge to main, or publish to production until the separate identity design, RLS, manager approval workflow, and end-to-end security tests are reviewed and explicitly approved.

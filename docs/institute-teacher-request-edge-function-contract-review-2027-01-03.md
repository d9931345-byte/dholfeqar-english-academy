# Institute teacher request endpoint — frontend contract and implementation gate (2027-01-03)

## Scope and evidence

This review is based on the current `institute.js` source on branch `institute-structure-2027` and the complete tracked `supabase/functions/` tree at review time. It records the exact browser contract; it does not claim that a corresponding endpoint exists in the live Supabase project.

Tracked Edge Functions are:
- `send-push-notification`
- `student-auth`

There is no tracked `supabase/functions/institute-teacher-requests/` directory or `index.ts`. The UI calls that endpoint anyway. Do not enable the teacher-request workflow until its backend is implemented and tested.

## Exact HTTP contract currently expected by the UI

- Method: `POST`
- URL: `/functions/v1/institute-teacher-requests`
- Headers: `Content-Type: application/json`, publishable `apikey`, manager session `Authorization: Bearer <access_token>`
- JSON body: `{ action, ...payload }`
- Non-2xx response: UI reads JSON `error` string and displays it.
- Successful `list`: UI expects `{ applications: [...] }`.
- Successful `approve`: UI expects `{ teacher: { username, temporary_password } }`.
- Successful `reject`: UI does not consume a response body.

## Actions and payloads observed in source

| Action | Payload | UI expectation |
|---|---|---|
| `list` | no additional fields | `applications` array |
| `approve` | `application_id`, `username` | `teacher.username`, one-time `teacher.temporary_password` |
| `reject` | `application_id`, `manager_note` | successful status only |

The UI validates a manager-selected username against `^[a-z0-9_]{4,24}$`. It displays applicant name, phone, first subject, stages, years of experience, note, manager note and created timestamp. Pending rows receive approve/reject controls; other statuses are displayed without actions.

## Security and data-integrity requirements before implementation

1. Verify the bearer token server-side and authorize the manager against the Institute manager role on every action. Never trust client-side manager checks.
2. Enforce one subject per teacher; validate the submitted subject against the approved subject catalog. The browser currently displays only the first item in `subjects`, so backend validation must not silently accept multiple subjects.
3. Restrict stages to the supported Institute stages and validate experience and all text lengths server-side.
4. Approval must be atomic and idempotent: concurrent approvals or retries must not create duplicate Auth users, teacher rows, memberships or account mappings.
5. Do not activate teacher access merely because an application exists. The manager's approval is the authority; record approver, timestamp, decision and audit event.
6. Username uniqueness must be checked transactionally. Do not disclose whether unrelated Auth accounts exist.
7. Temporary credentials must be generated server-side, returned once only after successful account creation, never stored in plaintext, never logged, and never returned by the list action. Require password change on first login.
8. A failed provisioning step must leave a recoverable, auditable state (the UI already displays a `provisioning` status) and must not create an active orphaned teacher account.
9. Define explicit CORS, method handling, request size limits, rate limiting, safe error responses and audit logging.
10. Ensure a teacher is assigned exactly one subject and that manager final subject assignment remains authoritative for student allocations.

## Blocking dependencies

- No tracked implementation for the endpoint.
- No verified backend schema/constraints or RPC contract for teacher applications and provisioning.
- No verified lifecycle contract joining Auth users, `institute_teachers`, teacher membership and `institute_teacher_accounts`.
- No demonstrated first-login password-change enforcement for this teacher account path.
- No integration or isolated end-to-end test evidence.

## Decision

Keep the current UI's unavailable-service handling. Do not create guessed SQL functions or a speculative Edge Function against unverified table columns. First obtain the exact teacher-application table definition, account provisioning lifecycle and Auth metadata contract from source/live read-only inspection, then implement and test the endpoint in an isolated environment. No production SQL, Auth writes, deployments or student/teacher records were changed by this review.

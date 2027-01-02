# Institute File Flow and Portal Session Integration Review
Date: 2027-01-03
Scope: static review of the feature-branch browser source and the exact fixed-section migration, cross-checked against the previously inspected live Storage policies and live student-auth Edge Function. No source code or live system was changed in this review.

## 1. File and receipt flows found in the branch

### Student payment receipts
- The manager UI posts a receipt through the legacy `institute_post_student_receipt` RPC, then reads the resulting row from `public.institute_receipts` and prints a browser receipt.
- No `storage.from(...)`, file upload, signed URL, or receipt image attachment is used in this flow.
- The browser receipt is a generated print view, not a persisted scan/photo of evidence.
- The retry idempotency key is stored in browser `localStorage`; it protects retry behavior only when the browser storage remains available and is not a server-side record of the original paper receipt.

### Teacher payout vouchers
- The manager UI calls the legacy `institute_pay_teacher` RPC first and, after successful posting, opens a print layout containing signature lines.
- The signature area is blank. There is no post-signature upload, scanned evidence, signed-voucher confirmation, or storage path in this flow.
- Therefore the current branch UI does not meet the agreed rule that a teacher's signed paper receipt and actual receipt date must be stored and confirmed before the payout counts as paid. The current ordering posts the payout before printing.

### Expenses and other evidence
- Expense posting sends `p_attachment_path: null`; no attachment upload or evidence persistence is wired.
- No Storage API calls were found in `institute.js`, `institute-register.html`, `institute-teacher.html`, `institute-student.html`, or `institute-parent.html` for the inspected branch version.
- No Institute-specific bucket/path integration is present in these reviewed pages.

## 2. Cross-check with live Storage policy inventory

- Live buckets are private `course-videos`, `payment-receipts`, and `academy-files`.
- `payment-receipts` currently allows authenticated uploads only under a first-level folder matching the caller's auth UID; manager SELECT is present. The reviewed Institute UI does not call this bucket.
- No dedicated private Institute bucket or teacher/student/guardian-scoped receipt evidence policy was observed.
- Do not reuse the Academy `payment-receipts` or `academy-files` buckets for Institute payout vouchers without a distinct, reviewed ownership/path model and role policies.

## 3. Teacher session and dashboard findings

- `institute-teacher.html` authenticates directly with `db.auth.signInWithPassword` using the synthetic teacher email convention, then calls `institute_get_teacher_dashboard_v1`.
- It does not call the live `student-auth` Edge Function and does not register an active session in `student_active_sessions`.
- The exact tracked migration's `institute_get_teacher_dashboard_v1` checks for an active teacher account mapping and active teacher row, then returns the current active subject assignments. It does not verify an approved teacher membership for the target 2027 academic year in the dashboard function itself.
- The dashboard projection includes student phone numbers. Confirm whether the teacher needs phone visibility for teaching operations; otherwise minimize this field.
- The browser keeps the Supabase session in persistent client auth storage and restores a teacher dashboard session on page load. No Institute-specific one-session/device gate is wired in this page.

## 4. Required implementation order

1. Replace immediate teacher payout posting with a draft voucher -> print -> capture signed evidence -> manager confirmation -> atomic payout flow. Persist the signed evidence in a private Institute bucket and store the actual signed date, uploader, object path, voucher ID, and audit events.
2. Add an Institute-specific student receipt proof flow if the institute requires uploaded evidence; distinguish a student's submitted transfer proof from manager-confirmed actual receipt. Do not let a client checkbox alone prove Mastercard settlement.
3. Add private storage paths and policies for student payment proofs, teacher signed payout vouchers, and any expense evidence. Restrict reads to the manager and the exact involved teacher/student as required; guardian access only through verified child links and only for child receipts.
4. Add server-side session enforcement for Institute students and teachers, including atomic replacement/locking, refresh-token/session behavior, logout, account disablement, and sensitive RPC checks. Do not claim physical-device identity when only an Auth session ID is tracked.
5. Add teacher-year membership validation to the dashboard read path, and decide whether student phone should be returned at all.
6. Trace all manager/teacher/student/guardian portal RPC calls and apply the same session/role scope consistently before enabling portals.

## 5. Status and safety

- This report is static source and live-policy analysis, not a code implementation.
- No file was uploaded, downloaded, enumerated, or altered.
- No SQL, RLS policy, Storage bucket, Edge Function, account, receipt, payout, or finance row was changed.
- No merge, production deployment, or role simulation was performed.

# Institute 2027 student registration, manager approval and teacher assignment security review

Status: static review and target workflow only. This is not a live feature certification or production migration. No production SQL, accounts, student records, merge or deployment were changed.

## 1. Agreed operating rules

- The intake is for the new 2027 academic cohort only; do not silently import or bind existing Academy students as the default route.
- The student submits an application, not an active Institute membership or login account.
- The manager personally approves/rejects each application. No paid content or Institute membership access before manager approval.
- The student may choose subjects and express a teacher preference during application, but those choices are requests, not final assignments.
- Manager approval is the authority for final teacher assignment. Each teacher teaches exactly one subject; more than one teacher may teach the same subject.
- A teacher's roster includes only students with an approved membership and a current active assignment to that teacher.
- Teacher assignment history is append-only. Reassignment closes the prior assignment and creates a new one; it must not rewrite old fee items, attendance, grades, notes or finance snapshots.
- The six fixed student sections remain the only sections: Sixth Scientific Boys/Girls, Sixth Literary Boys/Girls, Third Intermediate Boys/Girls. Do not introduce A/B classes or a class-size cap.
- Registration name accepts two, three or more names including compound names; student and guardian phone numbers are exactly 11 digits; home address is required for transport planning.

## 2. Current branch source observations

### Public registration form: `institute-register.html`

- The form currently displays the six academic section dimensions via stage/gender/branch fields and includes address, guardian and subject choices.
- Teacher selectors are intentionally absent; the page says teachers are selected after an approved directory is available.
- The submit handler always stops when at least one subject is selected, with the message that submission is paused until real teacher choices exist. Since at least one subject is mandatory, the current form cannot submit a valid application. This is a deliberate safety stop, but the intake is not operational.
- The form still enforces at least three name tokens, which conflicts with the accepted rule allowing two or more names. This must be corrected before enabling submissions.
- The page title states 2026–2027, while the agreed intake cohort is the new 2027 school year. Cohort labels and server validation need alignment.
- The form contains a hard-coded Mastercard destination number. This review does not verify ownership, account status or whether it is the correct approved payment destination. Do not treat a submitted transfer reference as payment confirmation.
- The client posts to an Edge Function named `institute-student-registration`, but the implementation was not found in the reviewed branch paths. Its actual schema, duplicate rules, authentication, validation and persistence behavior are therefore unverified.

### Manager registration queue: `institute.js`

- The manager UI reads public intake through `institute_list_registration_requests_v1`, shows student/guardian/address/payment/subject details, and offers preliminary accept/reject.
- The accept action uses `institute_review_registration_request_v1` and changes the request to `accepted_pending_account`; the UI explicitly says this does not create a login account.
- The next visible action is `institute_link_accepted_registration_to_existing_student_v1`, which links to an existing student account. Its confirmation text references the 2026–2027 year. This does not meet the new-cohort-first requirement and does not provide a verified create-new-student-account path.
- The manager can confirm a registration deposit via `institute_confirm_registration_deposit_v1`. The UI's confirmation prompt hardcodes 100,000 IQD even though the manager can change the configured amount. This is a correctness issue: confirmation must display and validate the exact amount recorded on that request, not a fixed prompt amount.
- The page includes a delete action for registration requests. A request that has been accepted, linked, paid or otherwise referenced must not be physically deleted; use a reasoned cancellation/withdrawal state and preserve audit history. Hard delete should be limited to safe unsubmitted/invalid intake cleanup under an explicit retention policy.
- The older application queue and public intake queue are distinct. They must not be conflated or used to auto-import existing Academy accounts.

### Manager-approved student roster and assignment UI

- The manager student list reads approved applications and separately looks up student memberships before showing assignment controls. This is a useful separation, but its security depends on server-side manager authorization and exact RLS; UI filtering is not a security boundary.
- The current code performs direct client SELECTs against `institute_memberships`, `institute_teachers` and `institute_subjects`. These must be checked against final RLS and preferably replaced with bounded manager-only read RPCs if direct reads expose broader records or inconsistent scope.
- The reviewed snippet shows the manager's active teacher directory and active subject catalogue are loaded for assignment. The continuation of the assignment writer and its exact SQL definition, ownership checks, history behavior and grants must be reviewed before approval.
- The teacher portal roster must be derived from active approved assignment rows, not from student-submitted preferences, pending applications or the teacher's subject name alone.

## 3. Required canonical lifecycle

Use explicit state transitions with server-side authorization and audit history:

1. `submitted_pending_review`: application is stored; no account, membership, teacher roster entry or paid access.
2. `manager_accepted_pending_payment` or `manager_accepted_pending_account`: manager decision recorded, but still no active membership/login until all release conditions are satisfied.
3. `payment_pending_verification`: cash not yet physically received or card not settled; no payment confirmation.
4. `payment_confirmed`: manager records the actual received/settled amount, method, date and evidence. For cash this means physically received; for Mastercard it means independently verified settlement, not merely an external reference.
5. `account_provisioning_pending`: only after manager approval and the defined deposit/fee condition; create the student identity securely through a trusted server-side function. Never accept a client-supplied role, membership ID, approval status or password hash.
6. `membership_approved`: create one 2027 Institute membership, link it to the newly provisioned student identity and accepted application, and grant the scoped student role. This must be one idempotent transaction or a recoverable, auditable provisioning saga.
7. `assignment_pending_manager_confirmation`: submitted subject/teacher preferences await manager review.
8. `assignment_active`: manager confirms a valid active teacher for each chosen subject. Only now may the student appear in that teacher's roster.
9. `rejected`, `withdrawn`, `cancelled`: terminal or controlled states with actor, timestamp and reason; no account or paid access is granted unless a later new approved application is explicitly created.

If the Institute decides deposit is not a prerequisite to membership, that condition must be an explicit manager-approved policy. Do not infer it from current UI behavior.

## 4. Teacher choice and assignment invariants

- Teacher directory endpoint returns only active, approved teachers for the selected academic year/section and only their single assigned subject.
- The public form may show a teacher selector only after the authoritative endpoint is secured and available. Do not invent teacher names or rely on a static client array.
- Each submitted subject choice must reference a real subject ID and, optionally, a teacher ID from that subject's active eligible teacher list. Do not trust submitted teacher names.
- Server validates that each teacher teaches exactly one subject and that the chosen teacher's subject matches the selected subject.
- Student choices remain preferences. Manager confirms/replaces teacher assignment before activation.
- Manager assignment writer checks manager role, approved 2027 membership, selected subject, teacher activity, one-subject teacher constraint, no duplicate active assignment and academic section compatibility.
- Reassignment appends an end date/status event for the old assignment and creates a new active row. All historical records keep their original teacher-of-record.
- Teacher roster query must join authenticated teacher identity to the current active assignment and approved membership on every request. It must not accept an arbitrary teacher ID from the browser as authorization.
- Pending, rejected, withdrawn, unapproved and unassigned students never appear in teacher rosters.

## 5. Account creation and duplicate safety

- Do not bind a new 2027 applicant to an old Academy account solely because name or phone matches. Similar names and recycled phone numbers are not sufficient identity proof.
- Before provisioning, check exact duplicate application and identity conflicts with a manager-facing resolution flow. Preserve rejected/withdrawn history; do not delete old account history to make a duplicate appear new.
- New student account creation must be performed server-side using a trusted admin credential unavailable to browser code. No service-role secret may be embedded in `institute-register.html` or `institute.js`.
- Generate a one-time temporary credential or secure invite through the trusted provisioning flow; require password change at first login. Do not expose passwords in public RPC responses, logs or manager list payloads.
- Account creation and membership activation must be idempotent: retries return the existing result for the same application; a changed application/account binding is rejected and requires audited manager correction.
- If account creation succeeds but membership creation fails, keep a recoverable provisioning state and retry safely. Never create duplicate auth users or duplicate memberships.

## 6. Deposit correctness and payment boundary

- The configured deposit amount must be snapshotted on each application at submission. Later manager changes must not rewrite earlier requests.
- The manager confirmation action must use the exact request amount and payment method; never hardcode 100,000 in the UI prompt.
- Cash deposit confirmation requires actual physical receipt. Mastercard requires a reference plus independent manager verification and settlement evidence; reference submission alone remains pending.
- Record who confirmed, actual date, method, exact amount, receipt number/evidence and status transition. Do not mark an amount paid solely because a user entered a reference.
- If deposit is optional or waived, record a distinct manager-authorized waiver event and reason rather than a fake zero receipt.
- Reconcile the registration deposit with the canonical student receipt/treasury ledger once the final finance schema exists; do not maintain a second disconnected money source.

## 7. Security and acceptance cases

| Case | Action | Expected result |
|---|---|---|
| REG01 | Anonymous visitor submits valid application | Pending request only; no auth user, membership or roster row |
| REG02 | Submit only two names | Accepted by validation, including compound-name cases |
| REG03 | Submit invalid phone length | Rejected server-side |
| REG04 | Submit an unlisted/forged subject or teacher ID | Rejected server-side |
| REG05 | Teacher is inactive or teaches another subject | Not offered and rejected if forged |
| REG06 | Student selects teacher preference | Preference stored; no roster visibility yet |
| REG07 | Manager rejects application | Reason/status audited; no account or membership |
| REG08 | Manager accepts application | Still no paid access before activation conditions |
| REG09 | Duplicate submit with same idempotency key | Same request returned; no duplicate |
| REG10 | Duplicate name or phone collision | Held for manager review; no silent account linking |
| REG11 | Manager confirms card using reference only | Remains unconfirmed/pending |
| REG12 | Manager confirms actual cash receipt | One source-linked receipt and deposit event |
| REG13 | Manager changes deposit setting after application | Existing application amount remains unchanged |
| REG14 | Manager confirms deposit | Confirmation amount equals request snapshot, not hardcoded UI amount |
| REG15 | Provision new student account after approval | One account and one 2027 membership; retry is idempotent |
| REG16 | Provisioning partially fails | Recoverable pending state; no duplicate account on retry |
| REG17 | Teacher A queries roster before assignment approval | Student absent |
| REG18 | Manager assigns student to teacher A for subject X | Student appears only in teacher A's subject-X roster |
| REG19 | Teacher A guesses student B/application ID | No unauthorized student data |
| REG20 | Manager reassigns student from teacher A to B | A loses current roster access; history and prior records remain with A |
| REG21 | Teacher A tries to read after reassignment | Current roster/records are denied except explicitly authorized historical teacher-of-record views |
| REG22 | Rejected/withdrawn/unapproved student queries portal | No Institute membership or paid content |
| REG23 | Old Academy student appears in intake duplicate match | No automatic import or membership; manager resolution required |
| REG24 | Client forges role/manager ID/membership status | Ignored/rejected; server derives actor and status |
| REG25 | User deletes an accepted/paid/linked request | Hard delete denied; audited cancellation workflow required |
| REG26 | Student and teacher pages queried directly without approved assignment | No data exposed |

These are acceptance requirements only; none have been executed.

## 8. Blocking items before enabling public registration

- [ ] Resolve the form's unconditional submit stop by implementing the real teacher directory and subject/teacher preference contract, or deliberately change the form to collect subjects only while clearly stating manager assignment follows. Do not leave a form that appears submit-ready but always fails.
- [ ] Change name validation to allow two or more names and align front-end/server validation.
- [ ] Align academic year labels and enforce 2027 cohort server-side.
- [ ] Inspect the actual `institute-student-registration` Edge Function source and its deployed status; its implementation was not established in this review.
- [ ] Inspect exact SQL definitions, RLS, grants and transaction behavior for all registration RPCs.
- [ ] Replace existing-account-only linking with a secure new-account provisioning workflow for new 2027 applicants; preserve historical Academy identity and require manager decision.
- [ ] Remove hardcoded payment destination from the form until manager confirms the official approved account; do not invent or assume bank/card details.
- [ ] Replace hardcoded deposit confirmation prompt with the request's stored amount.
- [ ] Prevent destructive deletion of accepted/paid/linked application history.
- [ ] Verify teacher roster is based only on active manager-confirmed assignments.
- [ ] Run REG01–REG26 in isolated disposable environment and delete test records after each agreed test section.
- [ ] Manager explicitly approves final SQL before production execution.

## 9. Current decision

The registration/approval/assignment flow is **not ready to enable publicly**. The form currently cannot submit a valid selected-subject application, the public registration Edge Function was not verified, the manager intake path visibly links accepted applicants to existing accounts rather than provisioning new 2027 accounts, and the fixed 100,000 IQD confirmation prompt can disagree with the manager-configured deposit. Continue branch-only review and implementation after exact source/schema discovery. No production changes, account creation, merge or deployment.

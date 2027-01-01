# Institute receipt entry and print test plan

**Status:** UI and client integration are committed to the development branch. The database RPC and finance tables remain review-only and have not been deployed to production. Live receipt issuance is therefore not yet enabled.

## UI and workflow
1. Manager opens Receipts; only approved institute student memberships are selectable.
2. Manager enters any positive whole-IQD amount and selects cash or Mastercard.
3. Mastercard requires a nonblank external reference and explicit manager verification.
4. A confirmation is shown before posting because posted receipts are immutable records.
5. The client calls `institute_post_student_receipt` once; it does not insert receipt, allocation, earnings or ledger rows separately.
6. On success, the returned serial receipt number is displayed and the receipt is sent to the browser print dialog.
7. The printed copy includes institute name, receipt number, student, amount, payment method, database timestamp where available, reference and notes.
8. The history lists recent receipts and supports printing a copy without creating a new receipt.

## Required database tests before activation
- Missing RPC or missing finance tables: UI shows an error and does not claim a receipt was issued.
- Reject zero, negative, decimal or unsafe integer amounts.
- Cash receipt: post exactly one receipt, one cash ledger inflow, matching allocations/credit and earnings.
- Mastercard receipt: reject missing reference and unchecked verification; accept only after manager confirmation.
- Partial payment, multiple overdue months, exact settlement and overpayment all reconcile.
- Retry after an ambiguous network failure must first check whether the receipt was already committed; do not blindly resubmit.
- Concurrent receipts for one membership do not over-allocate any fee item.
- Non-manager and anonymous users cannot post or read receipts.
- Receipt serial number remains unique and is not reused after rollback/sequence gaps.
- Print a test copy on the institute's actual printer and verify page size, margins, Arabic text and legibility.

## Printer notes
The current implementation invokes the browser's native print dialog. The manager chooses the connected printer there. Direct silent printing, printer discovery and printer-specific thermal commands are not implemented; those require a dedicated local print bridge or supported browser/device integration.

## Known limitations
- Receipt creation is blocked until the finance schema and `institute_post_student_receipt` RPC are reviewed, deployed and tested.
- The current printed receipt is a basic A5 browser-print layout, not yet a branded final template with the approved institute logo.
- The receipt history shows recent records only (up to 200).
- Do not use this screen to record a payment until the production database workflow has been explicitly approved and activated.

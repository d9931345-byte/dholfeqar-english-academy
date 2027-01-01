# Institute finance reporting — review test plan

**Status:** design/test cases only. The reporting SQL is on the development branch and has not been executed against Supabase.

## Views
- `institute_finance_dashboard_v`: single-row totals for receipts, allocations, student unpaid dues, teacher earned/unpaid amounts, institute share/net share, and separate cash/Mastercard balances.
- `institute_finance_monthly_v`: monthly receipt, share, expense, payroll and ledger movement totals.
- `institute_student_balance_v`: per-membership, per-month due/paid/remaining amounts.
- `institute_teacher_balance_v`: per-teacher earned/paid/remaining amounts.

## Reconciliation cases
1. No financial activity: every dashboard amount is zero; all views return no fabricated balances.
2. One fully allocated receipt: receipts equal allocations; teacher plus institute shares equal the allocated amount.
3. Partial receipt: student remaining balance decreases only by the allocated amount.
4. Overpayment: the unapplied part remains visible as student credit/unapplied receipt value and does not create teacher earnings or institute share until applied to a fee item.
5. Credit applied to a later month: new fee allocation and earnings appear once; cash ledger does not receive a second inflow.
6. Several monthly fees and receipts: per-student balances reconcile per month; aggregate totals do not multiply due to joins.
7. Partial teacher payout: teacher remaining equals earnings less payout allocations.
8. Operating expense and payroll: institute net share equals institute share less both expense and payroll totals; teacher earnings remain unchanged.
9. Mixed cash and Mastercard activity: each balance is calculated independently; combined cash/card balance is shown separately from institute net share.
10. Month boundaries: receipts, earnings, expenses, payroll and ledger movements appear in the month of their own event timestamp; confirm the intended database timezone before release.

## Authorization tests
- Institute manager can read all four views.
- Authenticated non-manager receives no rows through underlying manager-only RLS.
- Anonymous user cannot read the views.
- Confirm all underlying source tables have RLS enabled and manager-only SELECT policies before granting view access.
- Confirm PostgreSQL 15+ supports `security_invoker=true`; do not expose these views if the database version does not support it.

## Known limitations
- Opening balances are not represented; balances start from ledger activity only.
- Mastercard is a manager-verified clearing account, not a live bank integration.
- The monthly view uses event timestamps, not the fee service month.
- The current schema has no reversal posting workflow; reports are only as reliable as the posted ledger rows.
- These tests have not been run. No production schema or data has been changed.

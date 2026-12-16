# Finance management cockpit — 2026-12-16

## Identity and scope

User explicitly requested robust operational finance, crossing entries, billing and financial data while preserving other working modules. Standing authorization: implement, focused verification, publish. Isolated C: branch codex/finance-management-cockpit-20261216, base/public alias 2497ef919b4afa3639cb80417047cddd591447fe. Supabase qcvnsdrbcchaxvawcngk. F: coordination/reviewer assets and original unrelated SQL drafts left untouched.

## Behavior and boundaries

Financial landing page now has an executive view, month-by-month cash movement chart, canonical recorded-cost category chart, review/drill-down queue, account and latest-movement detail, UTF-8 safe CSV and an escaped printable/PDF report. Existing operational/fiscal/receivable/payable/cost/period workspaces retained in expandable sections; expanding mounts their existing readers and controls. Canonical summary hooks refresh every 60 seconds. No original financial writer, operational writer, emission path, Auth policy, financial eligibility boundary, table or money row changed.

Documented fiscal value uses incorporation date; receivable cohort uses title creation and current settlement balance; costs use their original source date and current coverage; movement flow uses occurred_on and whole-tenant scope. Customer/type filters are not pretended to filter cash; category/center filter only costs. Receivable liquidation can include money, credits, discounts and loss adjustments. It is not equated to bank inflow. Recorded costs retain coverage_complete=false. No revenue-minus-partial-cost profit is computed.

New read-only RPC public.get_finance_management_cash_overview(uuid,date,date) delegates to finance_private.management_cash_overview under unchanged finance_private.can_access. Anonymous/missing-identity/driver/other-company denial; explicit tenant/account joins; stable invoker public boundary and definer private reader with empty search_path. Excludes voided movements, ignores reversed reconciliation/receipt links, uses EXISTS to avoid multiplied links, separates movements classified as transfer from external-flow summaries, keeps account gross movements inclusive of transfers, and counts missing opening evidence without asserting balances. No writes, subscriptions, auto-reconciliation, billing or payments triggered.

## Verification

50 focused tests passed across 10 files: new native SQL reader (complete totals beyond recent-list limit, date scope, transfer distinction, voids, reversal semantics, multiple links, account/period evidence, access denial and read-only repeat); schema/precision/export safety; UI access, stale/failed refresh, invalid money and drill-down; existing financial filters/navigation and canonical receivable/fiscal/cost/movement-correction suites. Narrow synthetic finance fixtures validate executed SQL and source contracts; not a full production Auth/Storage/concurrency simulation. Targeted ESLint clean. Production build passed in 29.99s. Global typecheck had 25 pre-existing errors before this delta; final result recorded after completion. Complete hosted quality gate is not claimed.

Read-only production EXPLAIN ANALYZE of the scoped period query: 7.435 ms. No real user impersonation or fabricated transactions. Original contracts recorded in finance-management-source-2026-12-16.json; all 10 function bodies, security modes and ACLs unchanged after DDL.

## Database promotion

Applied migration 20261216204936. Private reader MD5 32f7c3cdf892985247332def9f0f1134; public wrapper MD5 148453027bf70dabf70ec9db6aa971ee. Authenticated execute allowed, anonymous denied, search_path empty. Security, performance and health checks complete with zero critical issues before and after. No Edge Function changes. No baseline/db push or schema reset.

## Compatible return

Promote the previous frontend alias 2497ef919b4afa3639cb80417047cddd591447fe. The additive read-only RPC can remain without consumers: it persists no money or new business state. Do not modify existing financial writers or delete movements, titles, bank evidence, driver expenses or history. Removing the new reader later requires removing its consumers first. Core source snapshot must still match before any unrelated intervention.

## Operational readiness remaining

Dashboard availability does not certify initial bank balances, actual receipt completeness, title correctness or company profit. Existing AGV records need real opening evidence, statement imports, receipts/payments review and reconciled pilot cycle. UI review queue links to existing authorized workflows; no old title is automatically collected, paid or rewritten.

## Documentation review

Checked current Supabase changelog and function security guidance: https://supabase.com/changelog.md and https://supabase.com/docs/guides/database/functions . No dependency/SDK or platform feature upgrade introduced.

Final typecheck: 25 pre-existing errors, no new financial cockpit errors. Browser inventory showed AGV tabs at /auth; authenticated visual smoke was unavailable and is not claimed. No login/session data read, cookies cleared, or financial transaction performed.

# External delivery history — 2026-12-16

User confirmed these invoices were already delivered in another system and explicitly authorized publication. Administrative grouping only; no operational load, trip, delivery outcome, proof or fiscal issuance is created.

## Validation

48 focused tests passed across 8 files, including native SQL execution with synthetic actors, tenant isolation, driver/anonymous denial, exact replay and 397 invoices (36 ms SQL fixture). Typecheck has 25 pre-existing errors outside this change; the new test typing error was corrected. ESLint had no errors. Build and deployment verification recorded after promotion. Full hosted gate is not represented as passed.

## Database and return

Migration creates an RLS-protected operator history ledger, immutable fiscal-document history marker and idempotent authenticated RPC. Existing operational writer remains unchanged (53568f53f34591ab008169a07da6f540). No real invoices grouped automatically: operator selects and confirms the external delivery declaration.

Compatible emergency return: external-delivery-history-rollback-2026-12-16.sql pauses new creation while preserving committed replay and all history. Keep the current frontend and pending-list filters; reverting to an old frontend would incorrectly offer historical invoices. Do not clear markers or drop the ledger.

## Scope

Abandoned allocation-view migration and prior unrelated SQL drafts excluded. Production target qcvnsdrbcchaxvawcngk. Preflight security, performance and health checks complete with zero critical issues. No Edge Function changes.

Database applied as ledger 20261216140417; RPC source MD5 12689c88220e6648f85b9657712d0f4c. Anonymous execution denied, authenticated RPC allowed, private trigger execution denied. Original writer hash preserved. Compatible pause/replay test passed (7 native tests total; 49 distinct focused tests). Build passed in 25.85s. Targeted ESLint clean.

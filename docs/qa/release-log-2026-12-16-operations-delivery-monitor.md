# Operations delivery monitor — 2026-12-16

## Scope and authorization

User requested the same expandable load → customer → invoice monitor as the supplied legacy screenshots, in Centro de operações, with live updates. Standing instruction authorizes publication after focused validation. No operational data writes, fiscal issuance, driver impersonation or remote vehicle commands.

## Contract

New read-only RPC public.operations_delivery_monitor_v1(uuid,text,integer,integer,text), authenticated operator/admin guard and explicit tenant joins. Anonymous execution denied, empty search_path, security definer. Page size 25; global totals independent of the visible page. Filters: search load/driver/plate/customer/NF, 7/30/90/all days, active/completed/all. Dates use scheduled_load_at then created_at. Archived/cancelled loads and external-history invoices excluded. Distinct fiscal document IDs prevent product counts from multiplying NFs. Current non-superseded outcomes match the active attempt. Legacy delivered item fallback requires every current item to be delivered. Realized customer means all its notes have a terminal result; partial/returned/refused/failed are separate from delivered NF totals.

Client IDs group multiple supplier notes as one customer delivery; missing IDs use recipient/city then stop/document fallback. No proof or delivery is invented. Server-confirmed data only; local driver queues are not counted as confirmed.

## Validation

14 tests across 3 files passed: native SQL, confirmed result, correction supersession, exact NF search, empty state, pagination 30 loads across 2 pages, scope/driver/anonymous denial, archived/history exclusions, multiple notes per customer, live event refresh/unsubscribe, stale-data hiding after refresh failure and existing dashboard error states. Native fixture extends historical schemas for the required columns; not a complete Supabase stack.

Targeted ESLint clean. Build passed in 26.14s. Global typecheck baseline has 25 pre-existing errors; full hosted quality gate is not declared approved. Read-only production SQL EXPLAIN ANALYZE completed in 237.461ms. No real authenticated identity was impersonated.

## Deployment and return

Supabase qcvnsdrbcchaxvawcngk: migrations 20261216143824 and incremental 20261216144001 applied. Final RPC source MD5 41ae97f8ee740c7f31927351ae3f631c. Existing writer functions untouched. Security/performance/health checks complete, zero critical issues before/after. No Edge Function changes.

Return: promote previous frontend cf0f193a816db972eb2fa048f8f3d8011b6215aa; additive read-only RPC may remain, with no persisted monitor data to migrate back. Do not change operational history, outcomes, current-attempt views, or financial contracts. Public alias SHA and chunks verified after deployment below.

# Administrative planning release and grouping selection — 2026-12-21

## Identity and state

- Base: `50b02cff8108dc48357ec6a99e842f01387d256d`, confirmed on `origin/main` and the public alias's `release.json`.
- Local candidate: `codex/admin-planning-release-20261221`. Validated locally; publication explicitly authorized by the user after review of the completed changes.
- Public backend origin: `https://qcvnsdrbcchaxvawcngk.supabase.co`.
- Database/Edge delta: none. Production inspection was read-only; no real note was released or given an outcome by this work.
- Coordination gate was attempted with the task/owner/path supplied in AGENTS.md. `F:/AGVLOG/agvlog.mjs` and drive F: are absent. The current instruction reserves commit/integration/publication to coordination and prohibits publishing an isolated task. The user subsequently authorized publication through the existing GitHub workflow as an explicit exception; no F: checkout or reviewer service is involved.

## Problem and resulting behavior

The operation redelivery request requires exactly one current dispatch stop in the load's trip. A confirmed inbound note assigned to a planned load with no trip and no stop cannot meet that condition. Reusing that request produces `redelivery_allocation_changed` even for an authorized administrator.

For the no-outcome branch only, inspect the existing operation document context. A confirmed context with `trip_id = null`, `current_outcome_id = null` and zero stops offers **Liberar nota para nova programação**. This opens the existing explicit document-removal confirmation, requiring a reason and using its current composition revision, existing permissions, durable request/recovery and native audited detach writer. Successful planning release has its own callback and notification; it is not represented as a delivery outcome or redelivery attempt.

Trips with stops retain the existing operation request / administrator approval path. Existing outcomes retain the balance-based redelivery path. Context read failures do not offer a planning release. No fiscal, delivery, finance, membership or history guard was removed.

The pending-note grouping dialog also exposes **Selecionar todos** and **Desmarcar todos** for the currently displayed groups. Both respect availability/execution/recovery locks. An explicitly empty selection survives background refresh. Vehicle/driver choices, date filters and group combinations are preserved.

## Validation

- `npx --no-install vitest run src/test/redeliveryFrontendDatabase.test.tsx src/test/PendingDocsGroupingAvailabilityRefresh.test.tsx src/test/PendingDocsGroupingImportDate.test.tsx src/test/OperationRedeliveryRequest.test.tsx --reporter=dot`: **27 tests / 4 files passed**, 29.67 seconds.
- The added release regression uses the real dialog, composition outbox and native PostgreSQL writer in an isolated PGlite fixture. It verifies the selected note is unassigned with status confirmed, another note remains assigned, no outcome or delivery attempt is created, one removal audit is present, and no driver-redelivery request is sent. The fixture executes the native detach core; the v2 wrapper's attach/new-location branch is outside this test's scope.
- The grouping regression clears selection, refreshes through the query SDK, selects all, excludes one group and verifies only the other groups' documents reach the actual creation outbox transport. Existing error-refresh tests now assert both bulk buttons stay locked.
- Targeted ESLint: passed for all eight changed/new TS/TSX files.
- `npm run build`: passed, 29.93 seconds. Existing dependency annotation and chunk-size warnings remain.
- `git diff --check`: passed.
- Full hosted Quality gate, authenticated production smoke and physical-device verification: not executed. No new claim is made about the pre-existing global TypeScript baseline or unrelated financial functionality.

## Return and remaining work

This candidate changes UI routing and selection controls only. It introduces no persisted format. Existing composition outbox versions remain unchanged, so a frontend return must preserve any pending document-removal requests and use the existing recovery flow, never clear browser storage.

Only this reviewed delta is staged for the user-authorized GitHub publication. Deployment verification is pending. An authenticated production write smoke remains pending; no real note will be changed as a publication test.

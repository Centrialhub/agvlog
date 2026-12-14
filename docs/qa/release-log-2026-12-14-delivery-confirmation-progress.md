# Release: individual delivery confirmation progress

## Identity and scope

- Operator: Codex; user explicitly authorized isolated C: checkout, focused testing and publication after the F: coordinator was unavailable (2026-12-14).
- Base/public SHA before change: b8de442d2ceb15949bd67297c256e8fa601a37ac; repository Centrialhub/agvlog.
- Target: agvlogistica.vercel.app; expected Supabase origin https://qcvnsdrbcchaxvawcngk.supabase.co.
- Frontend only. No database migrations, Edge bundles, fiscal documents, user sessions or delivery records changed by this release.
- Separate untracked running-load inclusion draft remains excluded from the explicit stage and release.

## Defect and result

The shared replay query returned pending counts only after processing the complete queue. A confirmed first delivery therefore stayed pending while a later upload or RPC was still running. Its query also awaited broad cache refreshes after all deliveries had been accepted.

After a valid server result, the transport emits a scoped confirmation notification. The global banner reads the durable remaining queue and updates the shared delivery replay cache immediately, independently of the next upload. Only visible delivery queries refresh at this point. Whole-graph refreshes after replay no longer delay the completed query result.

No local save, timeout or upload response is treated as a delivery ACK. Existing immutable requests, retry limits, quota deadlines, per-note evidence, batch ordering, single-flight and server validation are preserved. Scoped listeners ignore other actors/tenants and discard late reads after unmount or newer notifications.

## Validation and limits

- 2026-12-14 18:54 UTC: 164 tests passed across driverDeliverySyncBanner, driverDeliverySubmission, DriverDeliveriesComponent and DriverDeliveryBatchSheet. New regression holds the second RPC open and verifies the first pending entry disappears before replay finishes, without duplicate submission; remaining queue is retained.
- Explicit-file ESLint and git diff --check passed.
- Production build and public alias identity: pending final verification at commit time.
- Full typecheck/CI/database-and-e2e were not claimed; base has previously documented unrelated typecheck failures. This focused frontend patch changes no SQL or remote automation.
- Supabase inspection still reports a critical Data API health alert and PostgREST timeout messages. This release fixes stale UI confirmation timing; it does not establish that every device upload or backend timeout is resolved.
- Authenticated real-device replay remains to be observed with the operator; no synthetic real delivery was submitted.

## Rollback

Restore the prior frontend deployment b8de442d2ceb15949bd67297c256e8fa601a37ac. No persisted payload, outbox format, SQL or Edge contract changes; the previous reader can replay the same saved requests. Preserve local photos and pending queue on return.

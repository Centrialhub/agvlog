# Load header recovery — 2026-12-17

User reported an update blocked forever after Save and Recover. Production PostgreSQL logs 2026-12-17T11:30Z–12:30Z confirm repeated load_revision_conflict errors around 12:09Z. No real user impersonation or browser storage reset.

Root cause: uncertain commands were retained on every subsequent definitive rejection. An update with an obsolete expected_version could never become valid, leaving the session-wide aggregate outbox blocked.

Narrow fix: only SQLSTATE 40001 with exact message load_revision_conflict and action update archives the complete validated request as an actor/tenant/request-scoped rejected draft before removing that pending key. Storage write/read-back required before removal. Drafts displayed for review; no automatic rebase, overwrite, delete retry or status change. Transport, lock conflict, unknown ACK, access failure and other uncertain outcomes retain their original command. Existing RPC replay remains the only success path.

Safety contract checked in live apply_load_aggregate_command: MD5 730c7b6220202f76170fe158b9da43bf. Request advisory lock position 3340, committed-ledger read 3621, exact replay return 3955, version rejection 9377. Committed requests return their original ACK before CAS even if another writer has changed the load. No backend, SQL, RLS, financial or delivery writers changed.

34 focused tests passed across 4 files. Native SQL tests reproduce stale uncommitted update, confirm no overwrite, preserve draft and allow a reviewed save at current version. Lost committed ACK followed by another edit recovers without duplicate mutation. Negative tests retain transport/permission/lock/locked-state uncertainty, preserve original on archive quota failure, isolate actors and retain unrelated storage. Existing aggregate and editable-header suites passed. ESLint clean; build and typecheck results recorded below. Full hosted quality gate is not claimed.

Return: previous frontend remains compatible with pending format v1. Rejected drafts use a distinct prefix that the old command reader does not consume; do not remove these preserved drafts or old pending entries. No migrations, Edge deployments, fiscal issuance or real load edits performed. Source branch codex/load-save-recovery-20261217 based on public b103c90792b6a95b3a9fe47ae6bce6f181bfabe9.

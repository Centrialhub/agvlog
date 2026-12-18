-- Traceability includes historical/deleted rows, so its ordered reader cannot use
-- the existing partial (deleted_at is null) index. No visibility/ACL changes.
set local lock_timeout = '2s';
set local statement_timeout = '30s';
create index fiscal_documents_traceability_order_idx
  on public.fiscal_documents (tenant_id, created_at desc, id desc);

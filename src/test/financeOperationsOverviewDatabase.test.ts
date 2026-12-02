// @vitest-environment node
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createFinanceLedgerDatabase, financeAs, financeIds as i } from './helpers/financeLedgerDatabase';
let db: PGlite;
const trip = randomUUID(), trip2 = randomUUID(), load = randomUUID(), load2 = randomUUID(), cte = randomUUID(), title = randomUUID();
beforeAll(async () => {
  db = await createFinanceLedgerDatabase();
  // Narrow dependency fixture for correlation/access, not a replacement for the native CI schema.
  // The actual canonical cost implementation is exercised in the full PostgreSQL fixture and its own suite.
  await db.exec(`alter table drivers add column name text;
    create table vehicles(id uuid,tenant_id uuid,plate text);
    create table loads(id uuid,tenant_id uuid,load_number text);
    create table dispatch_trips(id uuid,tenant_id uuid,load_id uuid,driver_id uuid,vehicle_id uuid,status text,created_at timestamptz default now());
    create table dispatch_trip_loads(tenant_id uuid,dispatch_trip_id uuid,load_id uuid);
    create table receivables(id uuid,tenant_id uuid,load_id uuid,cte_document_id uuid,fiscal_document_id uuid,status text,amount numeric);
    create table cte_documents(id uuid,tenant_id uuid,load_ids uuid[],access_key text,status text);
    create table finance_fiscal_receivable_origins(tenant_id uuid,receivable_id uuid,state text,doc_type text,source_id uuid,fiscal_identity text);
    create table driver_expenses(tenant_id uuid,dispatch_trip_id uuid,approval_status text);
    create table payables(tenant_id uuid,dispatch_trip_id uuid,status text);
    create table driver_settlements(tenant_id uuid,dispatch_trip_id uuid,needs_recalculation boolean,status text);
    create table contractor_cte_sources(tenant_id uuid,access_key text);
    create function finance_private.canonical_trip_costs(uuid,uuid) returns table(amount numeric) language sql as $$select 0::numeric where false$$;
  `);
  await db.exec(readFileSync('supabase/migrations/20261202101829_finance_operations_overview.sql', 'utf8'));
  await db.query('insert into loads values($1,$2,$3),($4,$2,$5)', [load, i.tenant, 'QA-1', load2, 'QA-2']);
  await db.query("insert into dispatch_trips(id,tenant_id,load_id,status) values($1,$2,$3,'planned'),($4,$2,$5,'planned')", [trip, i.tenant, load, trip2, load2]);
  await db.query('insert into dispatch_trip_loads values($1,$2,$3)', [i.tenant, trip, load]);
  await db.query("insert into cte_documents values($1,$2,array[$3]::uuid[],'QA-KEY','authorized')", [cte, i.tenant, load]);
  await db.query("insert into receivables values($1,$2,$3,$4,null,'pending',1000)", [title, i.tenant, load, cte]);
  await db.exec('begin');
});
afterAll(async () => { await db.exec('rollback'); await db.close(); });
type Result = { value: { rows: Array<{ id: string; receivable_cents: string; title_count: number; shared_title_count: number }>; coverage: { cte_without_title: number; shared_titles: number } } };
it('counts the same title only once through primary, secondary and CT-e load links', async () => {
  const result = await financeAs<Result>(db, i.operator, 'select public.get_finance_operations_overview($1,1) value', [i.tenant]);
  expect(result.rows[0].value.rows.find(row => row.id === trip)).toMatchObject({ receivable_cents: '100000', title_count: 1, shared_title_count: 0 });
  expect(result.rows[0].value.coverage.cte_without_title).toBe(0);
});
it('rejects unauthorized tenant, driver and invalid page calls in SQL', async () => {
  await expect(financeAs(db, i.operator, 'select public.get_finance_operations_overview($1,1)', [i.otherTenant])).rejects.toThrow('finance_access_denied');
  await expect(financeAs(db, i.driverUser, 'select public.get_finance_operations_overview($1,1)', [i.tenant])).rejects.toThrow('finance_access_denied');
  await expect(financeAs(db, i.operator, 'select public.get_finance_operations_overview($1,0)', [i.tenant])).rejects.toThrow('finance_invalid_page');
});
it('refreshes after composition changes without multiplying a shared receivable', async () => {
  await db.query('update cte_documents set load_ids=array[$1,$2]::uuid[] where id=$3', [load, load2, cte]);
  const result = await financeAs<Result>(db, i.operator, 'select public.get_finance_operations_overview($1,1) value', [i.tenant]);
  expect(result.rows[0].value.rows).toHaveLength(2);
  for (const row of result.rows[0].value.rows) expect(row).toMatchObject({ receivable_cents: '0', shared_title_count: 1 });
  expect(result.rows[0].value.coverage.shared_titles).toBe(1);
  expect((await db.query<{ amount: string }>('select amount::text amount from receivables where id=$1', [title])).rows[0].amount).toBe('1000');
});

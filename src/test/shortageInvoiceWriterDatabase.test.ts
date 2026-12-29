// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { shortageInvoiceProducts, selectShortageProduct, shortagePayloadItems } from '@/lib/merchandiseShortages/shortageInvoice';
import { computeItemTotal } from '@/lib/merchandiseShortages/shortageCalculator';

// Native published writer, table/default definitions from baseline, synthetic
// identity/reference fixture. This is not a hosted Auth/RLS/concurrency smoke.
const definitions = JSON.parse(readFileSync('docs/qa/shortage-writer-before-2026-12-29.json', 'utf8')) as Array<{ definition: string }>;
const baseline = readFileSync('supabase/migrations/20260824224152_baseline.sql', 'utf8').replace(/\r\n/g, '\n');
const ids = { tenant: '10000000-0000-4000-8000-000000000001', other: '10000000-0000-4000-8000-000000000002',
  actor: '20000000-0000-4000-8000-000000000001', client: '30000000-0000-4000-8000-000000000001',
  doc: '40000000-0000-4000-8000-000000000001', foreign: '40000000-0000-4000-8000-000000000002',
  load: '50000000-0000-4000-8000-000000000001', driver: '60000000-0000-4000-8000-000000000001' };
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create schema auth; create schema finance_private;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table members(tenant_id uuid,user_id uuid,role text);
    create function public.is_tenant_operator_or_admin(t uuid) returns boolean language sql stable as $$select exists(select 1 from public.members where tenant_id=t and user_id=auth.uid() and role in ('admin','operator'))$$;
    create function public.is_tenant_member(t uuid) returns boolean language sql stable as $$select exists(select 1 from public.members where tenant_id=t and user_id=auth.uid())$$;
  `);
  for (const name of ['cases', 'history', 'items', 'sequences']) {
    const table = `public.merchandise_shortage_${name}`;
    const ddl = baseline.match(new RegExp(`CREATE TABLE ${table.replace(/\./g, '\\.')} \\([\\s\\S]*?\\n\\);`))?.[0];
    const defaults = baseline.match(new RegExp(`ALTER TABLE ONLY ${table.replace(/\./g, '\\.')}\\n\\s+ALTER COLUMN[\\s\\S]*?;`))?.[0];
    if (!ddl || !defaults) throw Error(`Missing baseline ${table}`);
    await db.exec(ddl + defaults);
  }
  await db.exec('alter table merchandise_shortage_sequences add primary key(tenant_id,sequence_year)');
  for (const name of ['delivery_occurrences', 'fiscal_documents', 'loads', 'cte_documents', 'drivers', 'vehicles', 'clients', 'merchandise_shortage_import_batches'])
    await db.exec(`create table public.${name}(id uuid primary key,tenant_id uuid,status text default 'unchanged')`);
  const number = baseline.match(/CREATE OR REPLACE FUNCTION public.next_merchandise_shortage_number\([\s\S]*?\$function\$;/)?.[0];
  if (!number) throw Error('Missing native number allocator'); await db.exec(number);
  for (const row of definitions) await db.exec(row.definition);
  await db.query('insert into members values($1,$2,\'operator\')', [ids.tenant, ids.actor]);
  await db.query('insert into fiscal_documents(id,tenant_id) values($1,$2),($3,$4)', [ids.doc, ids.tenant, ids.foreign, ids.other]);
  for (const [table, id] of [['clients', ids.client], ['loads', ids.load], ['drivers', ids.driver]])
    await db.query(`insert into ${table}(id,tenant_id) values($1,$2)`, [id, ids.tenant]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [ids.actor]);
}, 30000);
afterAll(async () => { await db?.close(); });

function payload() {
  const product = shortageInvoiceProducts({ invoice_products: { version: 1, items: [
    { code: 'A', description: 'Produto A', quantity: 10, unit: 'CX', total: 100 },
    { code: 'B', description: 'Produto B', quantity: 20, unit: 'UN', total: 400 },
  ] } })[0];
  const rows = selectShortageProduct([], product, true).map(item => ({ ...item, quantity: 2, quantity_text: '2' }));
  rows[0].total_amount = computeItemTotal(rows[0]);
  return { request_id: crypto.randomUUID(), occurrence_date: '2026-12-29', fiscal_document_id: ids.doc,
    customer_id: ids.client, load_id: ids.load, driver_id: ids.driver, invoice_number: '123', customer_name_snapshot: 'Cliente QA',
    items: shortagePayloadItems(rows) };
}
it('persists only the selected shortage line, quantities, source references and actor without changing the invoice/load', async () => {
  const result = await db.query<{ id: string }>('select create_merchandise_shortage_case($1,$2::jsonb) id', [ids.tenant, JSON.stringify(payload())]);
  const id = result.rows[0].id;
  expect((await db.query('select fiscal_document_id,customer_id,load_id,driver_id,total_amount::float8,created_by from merchandise_shortage_cases where id=$1', [id])).rows)
    .toEqual([{ fiscal_document_id: ids.doc, customer_id: ids.client, load_id: ids.load, driver_id: ids.driver, total_amount: 20, created_by: ids.actor }]);
  expect((await db.query('select product_code,quantity::float8,unit,unit_cost::float8,total_amount::float8 from merchandise_shortage_items where shortage_case_id=$1', [id])).rows)
    .toEqual([{ product_code: 'A', quantity: 2, unit: 'CX', unit_cost: 10, total_amount: 20 }]);
  expect((await db.query('select action from merchandise_shortage_history where shortage_case_id=$1', [id])).rows).toEqual([{ action: 'created' }]);
  expect((await db.query('select status from fiscal_documents where id=$1 union all select status from loads where id=$2', [ids.doc, ids.load])).rows)
    .toEqual([{ status: 'unchanged' }, { status: 'unchanged' }]);
});
it('rejects a source document from another company before persisting any shortage item', async () => {
  const before = (await db.query('select count(*)::int n from merchandise_shortage_cases')).rows;
  await expect(db.query('select create_merchandise_shortage_case($1,$2::jsonb)', [ids.tenant, JSON.stringify({ ...payload(), fiscal_document_id: ids.foreign })]))
    .rejects.toThrow('fiscal_document_not_found_in_tenant');
  expect((await db.query('select count(*)::int n from merchandise_shortage_cases')).rows).toEqual(before);
});

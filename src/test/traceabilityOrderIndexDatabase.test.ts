import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, expect, it, vi } from 'vitest';
vi.hoisted(async()=>{const {Blob,File}=await import('node:buffer');vi.stubGlobal('Blob',Blob);vi.stubGlobal('File',File);});
afterAll(()=>vi.unstubAllGlobals());
it('uses the full trace index for bounded pages while preserving history and tenant RLS',async()=>{
 const db=new PGlite();
 try {
  await db.exec(`create table fiscal_documents(id uuid primary key,tenant_id uuid not null,created_at timestamptz not null,deleted_at timestamptz);
   insert into fiscal_documents select md5(g::text)::uuid,case when g%2=0 then '10000000-0000-4000-8000-000000000001'::uuid else '10000000-0000-4000-8000-000000000002'::uuid end,
    '2026-01-01'::timestamptz+(g%1000)*interval '1 hour',case when g%3=0 then now() else null end from generate_series(1,20000)g;
   create role trace_reader;grant select on fiscal_documents to trace_reader;
   alter table fiscal_documents enable row level security;
   create policy trace_scope on fiscal_documents for select to trace_reader using(tenant_id=current_setting('app.tenant')::uuid);`);
  const before=(await db.query('select count(*)::int n from fiscal_documents')).rows;
  await db.exec('begin;'+readFileSync('supabase/migrations/20261218124416_traceability_document_order_index.sql','utf8')+'commit;analyze fiscal_documents;');
  expect((await db.query('select count(*)::int n from fiscal_documents')).rows).toEqual(before);
  await db.exec("set role trace_reader;set app.tenant='10000000-0000-4000-8000-000000000001';");
  const sql="select id,deleted_at from fiscal_documents where tenant_id='10000000-0000-4000-8000-000000000001' and created_at>='2026-02-07T12:00:00Z' order by created_at desc,id desc limit 51";
  const first=(await db.query<{id:string;deleted_at:unknown}>(sql+' offset 0')).rows;
  const next=(await db.query<{id:string}>(sql+' offset 50')).rows;
  expect(first).toHaveLength(51);expect(next).toHaveLength(51);expect(first[50].id).toBe(next[0].id);
  expect(first.slice(0,50).some(row=>row.deleted_at!==null)).toBe(true);
  expect(new Set([...first.slice(0,50),...next.slice(0,50)].map(row=>row.id)).size).toBe(100);
  expect((await db.query("select id from fiscal_documents where tenant_id='10000000-0000-4000-8000-000000000002'")).rows).toHaveLength(0);
  expect(JSON.stringify((await db.query('explain (format json) '+sql)).rows)).toContain('fiscal_documents_traceability_order_idx');
 } finally {await db.close();}
},20000);

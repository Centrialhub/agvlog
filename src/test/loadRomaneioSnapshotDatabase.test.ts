// @vitest-environment node
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
const migration=readFileSync('supabase/migrations/20261208161410_load_romaneio_invoice_snapshot.sql','utf8');
it('executes the print snapshot under RLS, totals products once and rejects cross-tenant and anonymous calls',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema private;
 create function auth.uid() returns uuid language sql as 'select nullif(current_setting(''test.actor'',true),'''')::uuid';
 create function private.request_tenant_id() returns uuid language sql as 'select nullif(current_setting(''test.tenant'',true),'''')::uuid';
 create function public.is_tenant_operator_or_admin(uuid) returns boolean language sql as 'select $1=private.request_tenant_id()';
 create table load_items(id uuid,tenant_id uuid,load_id uuid,fiscal_document_id uuid,weight_kg numeric,pallet_count integer);
 create table fiscal_documents(id uuid,tenant_id uuid,invoice_number text,remitter text,recipient text,recipient_city text,recipient_state text,recipient_neighborhood text,value numeric,weight_kg numeric,issue_date text);
 alter table load_items enable row level security;alter table fiscal_documents enable row level security;
 create policy tenant_items on load_items to authenticated using(tenant_id=private.request_tenant_id());
 create policy tenant_docs on fiscal_documents to authenticated using(tenant_id=private.request_tenant_id());
 grant usage on schema auth,private to authenticated;grant select on load_items,fiscal_documents to authenticated;
 insert into fiscal_documents values('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','123','Rem','Rec','Cidade','MG','Centro',100,999,'2026-12-08');
 insert into load_items select gen_random_uuid(),'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003',2,1 from generate_series(1,3000);
 insert into load_items values(gen_random_uuid(),'00000000-0000-4000-8000-000000000009','00000000-0000-4000-8000-000000000002',null,99,99);`);
 await db.exec(migration);
 await db.exec(`alter table fiscal_documents add column volume_count numeric;
 update fiscal_documents set volume_count=47;
 `);
 await db.exec(readFileSync('supabase/migrations/20261215112847_romaneio_fiscal_volumes.sql','utf8'));
 await db.exec(`alter table fiscal_documents add column recipient_cnpj text;alter table fiscal_documents add column client_id uuid;
 update fiscal_documents set recipient_cnpj='12345678000199',client_id='00000000-0000-4000-8000-000000000005';`);
 await db.exec(readFileSync('supabase/migrations/20261223201039_romaneio_recipient_delivery_identity.sql','utf8'));
 await db.exec(`set role authenticated;set test.actor='00000000-0000-4000-8000-000000000004';set test.tenant='00000000-0000-4000-8000-000000000001';`);
 const call="select get_load_romaneio_items_v1($1,array['00000000-0000-4000-8000-000000000002']::uuid[]) result";
 const result=await db.query<{result:Array<{weight_kg:number;pallet_count:number;fiscal_documents:{value:number}}> }>(call,['00000000-0000-4000-8000-000000000001']);
 expect(result.rows[0].result).toHaveLength(1);expect(result.rows[0].result[0]).toMatchObject({weight_kg:6000,pallet_count:3000,fiscal_documents:{value:100,volume_count:47,recipient_cnpj:'12345678000199',client_id:'00000000-0000-4000-8000-000000000005'}});
 expect((await db.query(call,['00000000-0000-4000-8000-000000000001'])).rows).toEqual(result.rows);
 await expect(db.query("select get_load_romaneio_items_v1($1,'{}'::uuid[])",['00000000-0000-4000-8000-000000000001'])).rejects.toMatchObject({code:'22023'});
 await expect(db.query(call,['00000000-0000-4000-8000-000000000009'])).rejects.toMatchObject({code:'42501'});
 await db.exec('set role anon');await expect(db.query(call,['00000000-0000-4000-8000-000000000001'])).rejects.toMatchObject({code:'42501'});
 }finally{await db.close();}
});

// @vitest-environment node
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {beforeAll,beforeEach,afterEach,afterAll,it,expect} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {createUnbilledFreightDatabase} from './helpers/unbilledFreightDatabase';
import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';
import {contractorGroupsSchema} from '@/lib/financial/contractorsContract';
const migration='supabase/migrations/20261221141343_finance_contractor_grouping.sql';
const sources=JSON.parse(readFileSync('docs/qa/finance-contractor-sources-2026-12-21.json','utf8')) as {functions:{signature:string;definition:string}[]};
const columns=JSON.parse(readFileSync('docs/qa/finance-contractor-reader-columns-2026-12-21.json','utf8')) as {table_name:string;column_name:string;type:string}[];
const dependencies=JSON.parse(readFileSync('docs/qa/finance-contractor-reader-dependencies-2026-12-21.json','utf8')) as {signature:string;definition:string}[];
const dependencyColumns=JSON.parse(readFileSync('docs/qa/finance-contractor-dependency-columns-2026-12-21.json','utf8')) as typeof columns;
let db:PGlite;
const contractor='ac000000-0000-4000-8000-000000000001',other='ac000000-0000-4000-8000-000000000002';
beforeAll(async()=>{
 db=await createUnbilledFreightDatabase();
 await db.exec('create schema if not exists private;create table if not exists public.client_portal_access(user_id uuid,tenant_id uuid,active boolean);');
 // Restore missing read-only catalog columns from the captured live schema.
 // Existing real constraints, financial writers and access functions stay installed.
 const allColumns=[...columns.map(c=>({...c,table_name:'public.'+c.table_name})),...dependencyColumns];
 for(const table of new Set(allColumns.map(c=>c.table_name))){
  await db.exec(`create table if not exists ${table}()`);
  const [schema,name]=table.split('.');
  const present=new Set((await db.query<{column_name:string}>('select column_name from information_schema.columns where table_schema=$1 and table_name=$2',[schema,name])).rows.map(c=>c.column_name));
  for(const c of allColumns.filter(c=>c.table_name===table&&!present.has(c.column_name))){
   if(present.has(c.column_name))continue;present.add(c.column_name);
   const exists=(await db.query<{present:boolean}>('select to_regtype($1) is not null present',[c.type])).rows[0].present;
   await db.exec(`alter table ${table} add column ${c.column_name} ${exists?c.type:'text'}`);
  }
 }
 // Captured read helpers have mutually dependent SQL declarations; validate on
 // execution after all definitions are restored, as in a schema-only restore.
 await db.exec('set check_function_bodies=off');
 for(const f of sources.functions)await db.exec(f.definition);
 for(const f of dependencies)await db.exec(f.definition);
 await db.exec('set check_function_bodies=on');
 await db.exec('grant execute on function public.get_finance_receivable_portfolio_summary(uuid,date,date,uuid),public.get_finance_receivables_page_v3(uuid,text,text,uuid,date,date,jsonb,text) to authenticated;');
 await db.exec(readFileSync(migration,'utf8'));
},30000);
beforeEach(async()=>{
 await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);
 await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role:'authenticated',active_tenant_id:i.tenant})]);
 await db.query("insert into clients(id,tenant_id,company_name,tax_id,is_supplier,active) values($1,$3,'Contratante A','11.222.333/0001-81',true,true),($2,$3,'Contratante B','11222333000262',true,true)",[contractor,other,i.tenant]);
});
afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>{await db?.close();});
async function rpc(name:string,args:unknown[]=[]){return(await operationRpc<{result:Record<string,unknown>}>(db,`select ${name}(${args.map((_,n)=>'$'+(n+1)).join(',')}) result`,args)).rows[0].result;}
async function seed(n=2,tax='11222333000181'){
 const docs:string[]=[],titles:string[]=[],recipients:string[]=[];
 for(let index=0;index<n;index++){
  const recipient=randomUUID(),doc=randomUUID(),title=randomUUID();docs.push(doc);titles.push(title);recipients.push(recipient);
  await db.query("insert into clients(id,tenant_id,company_name,active,is_supplier) values($1,$2,$3,true,false)",[recipient,i.tenant,'Destinatário '+index]);
  await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,client_id,remitter_cnpj,recipient,issue_date,freight_value,is_duplicate) values($1,$2,'inbound','confirmed',$3,$4,$5,'2026-01-01',10,false)",[doc,i.tenant,recipient,tax,'Destinatário '+index]);
  await db.query("insert into receivables(id,tenant_id,client_id,fiscal_document_id,description,amount,status,received_amount,created_at,due_date) values($1,$2,$3,$4,'Frete QA',10,'pending',0,'2026-01-01T15:00:00Z','2026-02-01')",[title,i.tenant,recipient,doc]);
 }
 return{docs,titles,recipients};
}
it('groups 200 recipients under one contractor without changing recipients, title debtors or delivery data',async()=>{
 const seeded=await seed(200);
 const before=(await db.query<{value:unknown}>("select jsonb_build_object('docs',(select jsonb_agg(to_jsonb(f) order by id) from fiscal_documents f),'titles',(select jsonb_agg(to_jsonb(r) order by id) from receivables r)) value")).rows[0].value;
 const directory=await rpc('get_finance_contractor_directory',[i.tenant]);expect((directory.rows as {id:string}[]).filter(row=>row.id===contractor)).toHaveLength(1);
 expect((directory.rows as {id:string}[]).some(row=>seeded.recipients.includes(row.id))).toBe(false);
 const summary=await rpc('get_finance_receivable_portfolio_summary',[i.tenant,null,null,contractor]);expect(summary).toMatchObject({total_titles:200,nominal_cents:'200000',open_cents:'200000'});
 const groups=await rpc('get_finance_contractor_groups',[i.tenant,null,null]);
 expect(()=>contractorGroupsSchema.parse(groups)).not.toThrow();
 expect((groups.rows as {id:string}[]).find(row=>row.id===contractor)).toMatchObject({document_count:200,recipient_count:200,portfolio:{total_titles:200,open_cents:'200000'}});
 const page=await rpc('get_finance_receivables_page_v3',[i.tenant,'','all',contractor,null,null,null,'all']);expect(page.total).toBe(200);
 expect((page.rows as {contractor_id:string}[]).every(row=>row.contractor_id===contractor)).toBe(true);
 expect((await rpc('get_finance_receivables_page_v3',[i.tenant,'Contratante A','all',contractor,null,null,null,'all'])).total).toBe(200);
 const after=(await db.query<{value:unknown}>("select jsonb_build_object('docs',(select jsonb_agg(to_jsonb(f) order by id) from fiscal_documents f),'titles',(select jsonb_agg(to_jsonb(r) order by id) from receivables r)) value")).rows[0].value;
 expect(after).toEqual(before);
});
it('selects closing sources by contractor while keeping recipient IDs in every source snapshot',async()=>{
 await db.query('update fiscal_documents set remitter_cnpj=$1 where id=any($2)', ['11222333000181',[i.doc,i.doc2]]);
 const source=await rpc('get_closing_report_sources',[i.tenant,{period_start:'2026-01-01',period_end:'2026-12-31',client_id:contractor}]);
 expect((source.documents as {document:{id:string;client_id:string}}[]).map(row=>row.document.id)).toEqual(expect.arrayContaining([i.doc,i.doc2]));
 expect((source.documents as {document:{client_id:string}}[]).every(row=>row.document.client_id!==contractor)).toBe(true);
});
it('uses exact full tax identity and exposes missing or ambiguous suppliers instead of falling back to a recipient',async()=>{
 await seed(1,'11222333000262');await seed(1,'00000000000000');
 expect(await rpc('get_finance_receivable_portfolio_summary',[i.tenant,null,null,other])).toMatchObject({total_titles:1});
 await db.query("insert into clients(id,tenant_id,company_name,tax_id,is_supplier,active) values($1,$2,'Duplicado','11222333000262',true,true)",[randomUUID(),i.tenant]);
 expect(await rpc('get_finance_receivable_portfolio_summary',[i.tenant,null,null,other])).toMatchObject({total_titles:0});
 expect(await rpc('get_finance_contractor_groups',[i.tenant,null,null])).toMatchObject({unassigned_titles:2});
});
it('filters forecast freight by the sender contractor, preserving the original note recipient',async()=>{
 await seed(2);
 expect(await rpc('get_finance_unbilled_freight_summary',[i.tenant,null,null,contractor])).toMatchObject({total_origins:2,available_count:2,forecast_cents:'2000'});
});
it('keeps financial permissions and tenant isolation, including direct private helpers',async()=>{
 await seed();expect(await rpc('get_finance_contractor_groups',[i.tenant,null,null])).toMatchObject({tenant_id:i.tenant});
 await expect(rpc('get_finance_contractor_directory',[i.otherTenant])).rejects.toThrow();
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);await expect(rpc('get_finance_contractor_directory',[i.tenant])).rejects.toThrow();
 const rights=(await db.query("select has_function_privilege('anon','public.get_finance_contractor_groups(uuid,date,date)','execute') anon,has_function_privilege('authenticated','finance_private.receivable_contractor_id(uuid,uuid)','execute') direct")).rows[0];expect(rights).toEqual({anon:false,direct:false});
});

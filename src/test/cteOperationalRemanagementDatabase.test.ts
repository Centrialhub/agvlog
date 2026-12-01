// @vitest-environment node
import {readFileSync} from 'node:fs';
import {beforeAll,beforeEach,afterEach,afterAll,it,expect} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {createRedeliveryDatabase} from './helpers/redeliveryDatabase';
import {operationRpc} from './helpers/operationOutcomeDatabase';
import {documentChangePayload,documentChangeIds as i} from './helpers/documentChangesDatabase';
let db:PGlite;
const source='74000000-0000-4000-8000-000000000021',target='74000000-0000-4000-8000-000000000022',doc='94000000-0000-4000-8000-000000000021',cte='94000000-0000-4000-8000-000000000022';
const forward=()=>db.exec(readFileSync('supabase/migrations/20261201133257_cte_operational_remanagement.sql','utf8'));
const command=async(name:string,p:unknown)=>(await operationRpc<{result:Record<string,unknown>}>(db,`select ${name}($1::jsonb) result`,[JSON.stringify(p)])).rows[0].result;
const fiscal=async()=>JSON.stringify((await db.query('select to_jsonb(c) catalog,to_jsonb(f) issued from cte_documents c join fiscal_documents f on f.id=c.id where c.id=$1',[cte])).rows);
beforeAll(async()=>{
 ({db}=await createRedeliveryDatabase());await db.exec('create schema if not exists private;create table if not exists cte_documents(id uuid primary key,tenant_id uuid,status text,load_ids uuid[],fiscal_document_ids uuid[])');
 const published=readFileSync('supabase/migrations/20260922195558_harden_complete_load_creation.sql','utf8');
 await db.exec(published.slice(0,published.indexOf('end $migration$;')+'end $migration$;'.length));
 await db.exec(readFileSync('supabase/migrations/20261130113909_invoice_product_items.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261201113756_planned_fiscal_note_detach.sql','utf8'));
},30000);
beforeEach(async()=>{
 await db.exec('begin');
 await db.query("insert into loads(id,tenant_id,load_number,status) values($1,$3,'CTE-A','planned'),($2,$3,'CTE-B','ready')",[source,target,i.tenant]);
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number,delivery_meta) values($1,$2,'inbound','confirmed','CTE-REMANEJO',$3::jsonb)",[doc,i.tenant,JSON.stringify({invoice_products:{version:1,items:[{line:1,code:'A',description:'Sabonete',quantity:5,unit:'UN',total:10},{line:2,code:'B',description:'Desodorante',quantity:2,unit:'UN',total:20}]}})]);
 await command('change_load_documents',await documentChangePayload(db,'attach',source,[doc]));
 await db.query("update loads set status='ready' where id=$1",[source]);
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number,load_id) values($1,$2,'outbound','authorized','CTE-QA',$3)",[cte,i.tenant,source]);
 await db.query("insert into cte_documents values($1,$2,'authorized',array[$3]::uuid[],array[$4]::uuid[])",[cte,i.tenant,source,doc]);
 await db.query('update fiscal_documents set cte_emitted_outbound_id=$1,cte_emitted_at=now() where id=$2',[cte,doc]);
});
afterEach(async()=>{await db.exec('rollback;reset role');});afterAll(async()=>{await db?.close();});
const detach=async()=>({...await documentChangePayload(db,'detach',source,[doc]),request_id:i.request2,target_stop:null});
it('reproduces the issued CT-e restriction, then detaches and reattaches in ready cargo without changing fiscal records',async()=>{
 const payload=await detach(),before=await fiscal();
 await expect(command('change_load_documents',payload)).rejects.toThrow('replanning_requires_fiscal_review');
 await forward();const result=await command('change_load_documents',payload);expect(result.removed).toBe(2);
 expect((await db.query('select load_id,cte_emitted_outbound_id from fiscal_documents where id=$1',[doc])).rows).toEqual([{load_id:null,cte_emitted_outbound_id:cte}]);
 const attach=await documentChangePayload(db,'attach',target,[doc]);attach.request_id='a0000000-0000-4000-8000-000000000088';await command('change_load_documents',attach);
 expect((await db.query('select count(*)::int n from load_items where fiscal_document_id=$1 and load_id=$2',[doc,target])).rows).toEqual([{n:2}]);
 expect(await fiscal()).toBe(before);expect(await command('change_load_documents',payload)).toEqual(result);
});
it('moves the entire invoice with its CT-e directly between loads and preserves replay and fiscal identity',async()=>{
 const context=(await operationRpc<{result:{revision:string}}>(db,'select get_load_replanning_context($1,$2,$3) result',[i.tenant,source,target])).rows[0].result;
 const itemIds=(await db.query<{id:string}>('select id from load_items where fiscal_document_id=$1 order by id',[doc])).rows.map(x=>x.id);
 const p={tenant_id:i.tenant,source_load_id:source,target_load_id:target,item_ids:itemIds,expected_document_ids:[doc],revision:context.revision,request_id:i.request2,reason:'Remanejo operacional conferido QA',target_stop:{mode:'unassigned'}};
 const before=await fiscal();await expect(command('replan_load_items',p)).rejects.toThrow('replanning_requires_fiscal_review');
 await forward();const result=await command('replan_load_items',p);expect(result.moved).toBe(2);expect(await command('replan_load_items',p)).toEqual(result);expect(await fiscal()).toBe(before);
 expect((await db.query('select load_id,cte_emitted_outbound_id from fiscal_documents where id=$1',[doc])).rows).toEqual([{load_id:target,cte_emitted_outbound_id:cte}]);
});
it.each(['delivered','returned','cancelled'])('does not erase final result %s during operational movement',async status=>{
 await forward();await db.query('update fiscal_documents set status=$1 where id=$2',[status,doc]);
 await expect(command('change_load_documents',await detach())).rejects.toThrow('replanning_requires_fiscal_review');
});
it('keeps the NFS-e restriction and existing function ownership, security mode and ACLs',async()=>{
 const metadata=async()=>JSON.stringify((await db.query("select oid,proowner,proacl,prosecdef from pg_proc where oid in ('_change_load_documents(uuid,uuid,uuid[],text,jsonb,text,text)'::regprocedure,'replan_load_items(jsonb)'::regprocedure) order by oid")).rows);
 const before=await metadata();await forward();expect(await metadata()).toBe(before);
 await db.query('update fiscal_documents set nfse_emitted_at=now() where id=$1',[doc]);
 await expect(command('change_load_documents',await detach())).rejects.toThrow('replanning_requires_fiscal_review');
});

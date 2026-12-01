import {operationRpc} from './helpers/operationOutcomeDatabase';
// @vitest-environment node
import {readFileSync} from 'node:fs';
import {afterAll,afterEach,beforeAll,beforeEach,expect,it} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {createRedeliveryDatabase} from './helpers/redeliveryDatabase';
import {documentChangeContext,documentChangePayload,documentChangeIds as i} from './helpers/documentChangesDatabase';
let db:PGlite;
async function changeDocuments(database:PGlite,payload:unknown){return (await operationRpc<{result:Record<string,unknown>}>(database,'select change_load_documents($1::jsonb) result',[JSON.stringify(payload)])).rows[0].result;}
const load='74000000-0000-4000-8000-000000000011',target='74000000-0000-4000-8000-000000000012',doc='94000000-0000-4000-8000-000000000011',cte='94000000-0000-4000-8000-000000000012';
beforeAll(async()=>{
 ({db}=await createRedeliveryDatabase());await db.exec('create schema if not exists private');
 await db.exec('create table if not exists cte_documents(id uuid primary key,tenant_id uuid,status text,load_ids uuid[],fiscal_document_ids uuid[])');
 // Reproduce the published attach exception, without unrelated load-creation APIs.
 const published=readFileSync('supabase/migrations/20260922195558_harden_complete_load_creation.sql','utf8');
 await db.exec(published.slice(0,published.indexOf('end $migration$;')+'end $migration$;'.length));
 await db.exec(readFileSync('supabase/migrations/20261130113909_invoice_product_items.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261201113756_planned_fiscal_note_detach.sql','utf8'));
},30000);
afterAll(async()=>{await db?.close();});
beforeEach(async()=>{await db.exec('begin');
 await db.query("insert into loads(id,tenant_id,load_number,status) values($1,$3,'FISCAL-A','planned'),($2,$3,'FISCAL-B','planned')",[load,target,i.tenant]);
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number) values($1,$2,'inbound','confirmed','FISCAL-QA')",[doc,i.tenant]);
 await db.query('update fiscal_documents set delivery_meta=$1::jsonb where id=$2',[JSON.stringify({invoice_products:{version:1,items:[{line:1,code:'A',description:'Sabonete',quantity:5,unit:'UN',total:10},{line:2,code:'B',description:'Desodorante',quantity:2,unit:'UN',total:20}]}}),doc]);
 const p=await documentChangePayload(db,'attach',load,[doc]);await changeDocuments(db,p);
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number) values($1,$2,'outbound','authorized','CTE-QA')",[cte,i.tenant]);
 await db.query("insert into cte_documents(id,tenant_id,status,load_ids,fiscal_document_ids) values($1,$2,'authorized','{}',array[$3]::uuid[])",[cte,i.tenant,doc]);
 await db.query('update fiscal_documents set cte_emitted_outbound_id=$1,cte_emitted_at=now() where id=$2',[cte,doc]);
});
afterEach(async()=>{await db.exec('rollback;reset role');});
const fiscal=async()=>JSON.stringify((await db.query('select to_jsonb(c) catalog,to_jsonb(f) issued from cte_documents c join fiscal_documents f on f.id=c.id where c.id=$1',[cte])).rows);
const detach=async()=>({...await documentChangePayload(db,'detach',load,[doc]),request_id:i.request2,target_stop:null});
it('detaches an unstarted invoice, reattaches it elsewhere and preserves the complete issued CT-e',async()=>{
 const before=await fiscal();const context=await documentChangeContext(db,load,[doc]);
 expect((context as unknown as {documents:{can_detach_preserving_fiscal:boolean}[]}).documents[0].can_detach_preserving_fiscal).toBe(true);
 const payload=await detach(),result=await changeDocuments(db,payload);expect(result.document_count).toBe(1);expect(result.removed).toBe(2);
 expect((await db.query('select load_id,cte_emitted_outbound_id from fiscal_documents where id=$1',[doc])).rows).toEqual([{load_id:null,cte_emitted_outbound_id:cte}]);expect(await fiscal()).toBe(before);
 const attach=await documentChangePayload(db,'attach',target,[doc]);attach.request_id='a0000000-0000-4000-8000-000000000099';await changeDocuments(db,attach);
 expect((await db.query('select load_id from fiscal_documents where id=$1',[doc])).rows).toEqual([{load_id:target}]);expect(await fiscal()).toBe(before);
 expect(await changeDocuments(db,payload)).toEqual(result);
});
it('rejects stale fiscal review after the issued CT-e acquires a load reference',async()=>{
 const payload=await detach();await db.query('update cte_documents set load_ids=array[$1]::uuid[] where id=$2',[load,cte]);
 await expect(changeDocuments(db,payload)).rejects.toThrow('document_change_revision_changed');
 expect((await db.query('select load_id from fiscal_documents where id=$1',[doc])).rows).toEqual([{load_id:load}]);
});
it.each(['delivered','returned','cancelled'])('keeps final result %s protected',async status=>{
 await db.query('update fiscal_documents set status=$1 where id=$2',[status,doc]);const before=await fiscal();
 await expect(changeDocuments(db,await detach())).rejects.toThrow('replanning_requires_fiscal_review');expect(await fiscal()).toBe(before);
});
it('keeps the classifier private and does not allow a foreign document through an authorized load',async()=>{
 expect((await db.query("select has_function_privilege('authenticated','private.can_detach_planned_fiscal_document(uuid,uuid,uuid)','execute') allowed")).rows).toEqual([{allowed:false}]);
 expect((await db.query('select private.can_detach_planned_fiscal_document($1,$2,$3) allowed',[i.otherTenant,load,doc])).rows).toEqual([{allowed:false}]);
});

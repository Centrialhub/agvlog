// @vitest-environment node
import {readFileSync} from 'node:fs';
import {afterAll,afterEach,beforeAll,beforeEach,expect,it} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {createRedeliveryDatabase} from './helpers/redeliveryDatabase';
import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';
let db:PGlite,stop:string,trip:string;
const request='f2000000-0000-4000-8000-000000000001';
beforeAll(async()=>{
 ({db,stop,trip}=await createRedeliveryDatabase());
 await db.exec(`create schema if not exists private;alter table operational_events add column if not exists report_details jsonb;
 create or replace function private.is_request_tenant_member(t uuid) returns boolean language sql as
 'select exists(select 1 from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active)';`);
 await db.exec(readFileSync('supabase/migrations/20261211184552_approve_driver_redelivery.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261211191749_operation_redelivery_request.sql','utf8'));
},30000);
beforeEach(async()=>{await db.exec('begin');});afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>{await db?.close();});
async function payload(){const c=(await operationRpc<{c:{revision:string;blocking_reason:string}}>(db,'select get_redelivery_context($1,$2) c',[i.tenant,i.doc])).rows[0].c;
 expect(c.blocking_reason).toBe('redelivery_requires_recorded_outcome');return {tenant_id:i.tenant,load_id:i.load,document_id:i.doc,request_id:request,revision:c.revision,reason:'Valor insuficiente para rota QA'};}
async function submit(p:unknown){return (await operationRpc<{r:{event_id:string;status:string}}>(db,'select request_operation_redelivery_v1($1::jsonb) r',[JSON.stringify(p)])).rows[0].r;}
it('registers an operation request without a driver outcome or releasing the note; retry is identical',async()=>{
 const p=await payload(),r=await submit(p);expect(r.status).toBe('requested');expect(await submit(p)).toEqual(r);
 expect((await db.query('select count(*)::int n from delivery_document_outcomes')).rows[0]).toEqual({n:0});
 expect((await db.query('select load_id from fiscal_documents where id=$1',[i.doc])).rows[0]).toEqual({load_id:i.load});
 expect((await db.query("select payload->>'source' source,report_details->>'event_subtype' subtype from operational_events where id=$1",[r.event_id])).rows[0]).toEqual({source:'operation',subtype:'solicitar_reentrega'});
 await expect(submit({...p,reason:'Outro motivo QA'})).rejects.toThrow('request_key_mismatch');
 expect((await db.query('select count(*)::int n from operational_events')).rows[0]).toEqual({n:1});
});
it('lets an admin approve the operation request through the native audited release',async()=>{
 const r=await submit(await payload());
 await db.query("update tenant_memberships set role='admin' where tenant_id=$1 and user_id=$2",[i.tenant,i.operator]);
 const c=(await operationRpc<{c:{revision:string;can_approve:boolean;items:Array<{id:string}>}}>(db,'select get_driver_redelivery_approval_context_v1($1,$2) c',[i.tenant,r.event_id])).rows[0].c;
 expect(c.can_approve).toBe(true);
 await operationRpc(db,'select approve_driver_redelivery_v1($1::jsonb)',[JSON.stringify({tenant_id:i.tenant,event_id:r.event_id,request_id:'f2000000-0000-4000-8000-000000000002',revision:c.revision,reason:'Conferido pela administração QA',confirmed_not_delivered:true,items:c.items.map(row=>({source_item_id:row.id,item_description:'Produto QA',pallet_count:1,weight_kg:12,volume_m3:0.5}))})]);
 expect((await db.query('select load_id from fiscal_documents where id=$1',[i.doc])).rows[0]).toEqual({load_id:null});
});
it('rejects stale context, wrong load, tenant, short reason, driver and anonymous calls',async()=>{
 const p=await payload();
 await expect(submit({...p,revision:'0'.repeat(64)})).rejects.toThrow('context_changed');
 await expect(submit({...p,load_id:i.doc})).rejects.toThrow('context_changed');
 await expect(submit({...p,tenant_id:i.otherTenant})).rejects.toThrow('not_authorized');
 await expect(submit({...p,reason:'x'})).rejects.toThrow('invalid_operation_redelivery');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);await expect(submit(p)).rejects.toThrow('not_authorized');
 expect((await db.query("select has_function_privilege('anon','public.request_operation_redelivery_v1(jsonb)','execute') allowed,has_table_privilege('authenticated','private.operation_redelivery_requests','select') direct")).rows[0]).toEqual({allowed:false,direct:false});
});

// @vitest-environment node
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import type {PGlite} from '@electric-sql/pglite';
import {beforeAll,beforeEach,afterEach,afterAll,expect,it} from 'vitest';
import {createRedeliveryDatabase} from './helpers/redeliveryDatabase';
import {operationIds as i,operationRpc,operationPayload} from './helpers/operationOutcomeDatabase';
const source=JSON.parse(readFileSync('docs/qa/pending-redelivery-source-2026-12-15.json','utf8')) as {functions:{proname:string;definition:string}[]};
let db:PGlite,stop:string;
beforeAll(async()=>{
 ({db,stop}=await createRedeliveryDatabase());
 await db.exec(`create schema if not exists private;alter table operational_events add column if not exists report_details jsonb;
 create or replace function private.is_request_tenant_member(t uuid) returns boolean language sql as
 'select exists(select 1 from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active)';`);
 await db.exec(readFileSync('supabase/migrations/20261211184552_approve_driver_redelivery.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261211191749_operation_redelivery_request.sql','utf8'));
 for(const fn of source.functions)await db.exec(fn.definition+';');
 await db.exec(readFileSync('supabase/migrations/20261215121047_approve_unvisited_redelivery.sql','utf8'));
},40000);
beforeEach(async()=>{await db.exec('begin');await db.query("update tenant_memberships set role='admin' where tenant_id=$1 and user_id=$2",[i.tenant,i.operator]);await db.query("update dispatch_stops set status='pending',actual_arrival_at=null,actual_departure_at=null where id=$1",[stop]);});
afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>{await db?.close();});
async function request(){const c=(await operationRpc<{c:{revision:string}}>(db,'select get_redelivery_context($1,$2) c',[i.tenant,i.doc])).rows[0].c;
 return (await operationRpc<{r:{event_id:string}}>(db,'select request_operation_redelivery_v1($1::jsonb) r',[JSON.stringify({tenant_id:i.tenant,load_id:i.load,document_id:i.doc,request_id:randomUUID(),revision:c.revision,reason:'Nota não embarcou; mercadoria disponível no galpão para remanejo'})])).rows[0].r;
}
async function payload(event:string){const c=(await operationRpc<{c:{revision:string;items:Record<string,unknown>[]}}>(db,'select get_driver_redelivery_approval_context_v1($1,$2) c',[i.tenant,event])).rows[0].c;
 return {tenant_id:i.tenant,event_id:event,request_id:randomUUID(),revision:c.revision,confirmed_not_delivered:true,reason:'Administração conferiu a mercadoria disponível para nova carga',
  items:c.items.map(row=>({source_item_id:row.id,item_description:row.item_description||'Produto QA',pallet_count:Number(row.pallet_count)||0,weight_kg:Number(row.weight_kg)||0,volume_m3:Number(row.volume_m3)||0}))};
}
async function approve(p:unknown){return (await operationRpc<{r:Record<string,unknown>}>(db,'select approve_driver_redelivery_v1($1::jsonb) r',[JSON.stringify(p)])).rows[0].r;}
it('reproduces load_locked on ordinary removal and the former approval failure on a stop never visited',async()=>{
 await expect(operationRpc(db,'select get_load_document_change_context($1,$2,$3)',[i.tenant,i.load,[i.doc]])).rejects.toThrow('load_locked');
 const ev=await request();await db.exec(source.functions.find(f=>f.proname==='record_operation_document_outcome')!.definition+';');
 await expect(approve(await payload(ev.event_id))).rejects.toThrow('operation_outcome_requires_arrival');
 expect((await db.query('select load_id from fiscal_documents where id=$1',[i.doc])).rows[0]).toEqual({load_id:i.load});
 expect((await db.query('select resolved_at from operational_events where id=$1',[ev.event_id])).rows[0]).toEqual({resolved_at:null});
});
it('releases only the approved undelivered note without inventing arrival, departure, receiver or proof',async()=>{
 const ev=await request();expect(await approve(await payload(ev.event_id))).toMatchObject({status:'approved',document_id:i.doc,load_id:null,available_for_planning:true});
 expect((await db.query('select load_id,status from fiscal_documents where id=$1',[i.doc])).rows[0]).toEqual({load_id:null,status:'confirmed'});
 expect((await db.query('select actual_arrival_at,actual_departure_at from dispatch_stops where id=$1',[stop])).rows[0]).toEqual({actual_arrival_at:null,actual_departure_at:null});
 expect((await db.query('select count(*)::int n from proof_of_delivery where fiscal_document_id=$1',[i.doc])).rows[0]).toEqual({n:0});
 expect((await db.query('select outcome from delivery_document_outcomes where fiscal_document_id=$1',[i.doc])).rows[0]).toEqual({outcome:'not_delivered'});
 expect((await db.query('select load_id from fiscal_documents where id=$1',[i.doc2])).rows[0]).toEqual({load_id:i.load});
});
it('retains the original immutable approval for replay and creates no duplicate attempts',async()=>{
 const ev=await request(),p=await payload(ev.event_id);const result=await approve(p);expect(await approve(p)).toEqual(result);
 expect((await db.query('select count(*)::int n from delivery_attempts where fiscal_document_id=$1',[i.doc])).rows[0]).toEqual({n:1});
 await expect(approve({...p,request_id:randomUUID()})).rejects.toThrow('already_approved');
});
it('does not relax the ordinary delivery/result API or permit an unapproved authorization marker',async()=>{
 const p=await operationPayload(db,stop);for(const outcome of ['delivered','not_delivered','returned']){
  await expect(operationRpc(db,'select record_operation_document_outcome($1::jsonb)',[JSON.stringify({...p,outcome,redelivery_approval_event_id:randomUUID()})])).rejects.toThrow('requires_arrival');
 }
 expect((await db.query('select count(*)::int n from delivery_document_outcomes')).rows[0]).toEqual({n:0});
});
it('does not let an operator forge an administrative marker to bypass arrival',async()=>{
 const ev=await request();const p=await operationPayload(db,stop);
 await db.query(`update operational_events set resolved_at=clock_timestamp(),report_details=report_details||jsonb_build_object(
  'approval_granted',true,'approval_actor_id',$2::uuid,'approval_request_id',$3::uuid) where id=$1`,[ev.event_id,i.operator,p.request_id]);
 await db.query("update tenant_memberships set role='operator' where tenant_id=$1 and user_id=$2",[i.tenant,i.operator]);
 await expect(operationRpc(db,'select record_operation_document_outcome($1::jsonb)',[JSON.stringify({...p,outcome:'not_delivered',redelivery_approval_event_id:ev.event_id})])).rejects.toThrow('requires_arrival');
 expect((await db.query('select count(*)::int n from delivery_document_outcomes')).rows[0]).toEqual({n:0});
});
it('keeps fiscal review and explicit non-delivery confirmation required',async()=>{
 const ev=await request(),p=await payload(ev.event_id);await expect(approve({...p,confirmed_not_delivered:false})).rejects.toThrow('invalid_redelivery_approval');
 await db.query('update fiscal_documents set cte_emitted_at=clock_timestamp() where id=$1',[i.doc]);
 const c=(await operationRpc<{c:Record<string,unknown>}>(db,'select get_driver_redelivery_approval_context_v1($1,$2) c',[i.tenant,ev.event_id])).rows[0].c;
 expect(c).toMatchObject({can_approve:false,blocking_reason:'redelivery_requires_fiscal_review'});
 await expect(approve({...p,revision:c.revision})).rejects.toThrow('redelivery_requires_fiscal_review');
});
it('rejects stale review, invalid remainder and operator approval with no partial release',async()=>{
 const ev=await request(),p=await payload(ev.event_id);
 await expect(approve({...p,items:[]})).rejects.toThrow();
 await db.query("update operational_events set description='Outra conferência' where id=$1",[ev.event_id]);await expect(approve(p)).rejects.toThrow('context_changed');
 await db.query("update tenant_memberships set role='operator' where tenant_id=$1 and user_id=$2",[i.tenant,i.operator]);await expect(approve(p)).rejects.toThrow('not_authorized');
 expect((await db.query('select load_id from fiscal_documents where id=$1',[i.doc])).rows[0]).toEqual({load_id:i.load});
 expect((await db.query('select count(*)::int n from private.driver_redelivery_approvals')).rows[0]).toEqual({n:0});
});

// @vitest-environment node
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import type {PGlite} from '@electric-sql/pglite';
import {beforeAll,beforeEach,afterEach,afterAll,expect,it} from 'vitest';
import {createOperatorEventDatabase,inconsistentResolvedEvent} from './helpers/operatorEventDatabase';
import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';
import {seedCorrectableOutcome,correctionPayload,correctOperation} from './helpers/operationCorrectionDatabase';

let db:PGlite;let stop:string;let trip:string;
beforeAll(async()=>{({db,stop,trip}=await createOperatorEventDatabase());await db.exec(readFileSync('supabase/migrations/20261215102733_operator_event_amendments.sql','utf8'));},40000);
beforeEach(async()=>{await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);});
afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>{await db?.close();});
async function context(event=inconsistentResolvedEvent,tenant=i.tenant){return (await operationRpc<{result:Record<string,unknown>}>(db,'select get_operator_event_edit_context_v1($1,$2) result',[tenant,event])).rows[0].result;}
async function payload(event=inconsistentResolvedEvent){const c=await context(event);return {version:1,tenant_id:i.tenant,actor_id:i.operator,request_id:randomUUID(),event_id:event,revision:c.revision,event_type:(c.event as {event_type:string}).event_type,severity:'high',description:'Relato revisado e conferido pela operação',reason:'Motorista informou a correção na conferência'};}
async function amend(value:unknown){return (await operationRpc<{result:Record<string,unknown>}>(db,'select amend_operator_event_v1($1::jsonb) result',[JSON.stringify(value)])).rows[0].result;}
async function deliveryEvent(){await seedCorrectableOutcome(db,stop,true);const event=randomUUID();await db.query(`insert into operational_events(id,tenant_id,load_id,dispatch_trip_id,dispatch_stop_id,fiscal_document_id,client_id,event_type,severity,description,report_details,created_at,updated_at,visible_to_client,client_action_required)
 values($1,$2,$3,$4,$5,$6,$7,'delivered','low','Baixa original do motorista','{"label":"ENTREGUE"}',now(),now(),false,false)`,[event,i.tenant,i.load,trip,stop,i.doc,i.client]);return event;}

it('edits even a resolved report with immutable before/after evidence, preserving resolution and bindings',async()=>{
 const before=(await db.query<Record<string,unknown>>('select * from operational_events where id=$1',[inconsistentResolvedEvent])).rows[0];
 const p=await payload();p.event_type='damaged';const result=await amend(p);expect(result).toMatchObject({confirmed:true,event_id:inconsistentResolvedEvent,request_id:p.request_id});
 const after=(await db.query('select * from operational_events where id=$1',[inconsistentResolvedEvent])).rows[0];
 expect(after).toMatchObject({...before,event_type:'damaged',severity:'high',description:p.description,report_details:{},updated_at:expect.any(Date)});
 const audit=(await db.query<{before_event:unknown;after_event:unknown;reason:string}>('select before_event,after_event,reason from private.operational_event_amendments')).rows[0];
 expect(audit.before_event).toMatchObject({event_type:'other',description:before.description});expect(audit.after_event).toMatchObject({event_type:'damaged',description:p.description});expect(audit.reason).toBe(p.reason);
 expect((await context()).history).toHaveLength(1);
});
it('replays the exact committed edit once and rejects reuse with different contents',async()=>{
 const p=await payload();const first=await amend(p);expect(await amend(p)).toEqual(first);
 await expect(amend({...p,description:'Outro relato com a mesma chave'})).rejects.toThrow('request_key_mismatch');
 expect((await db.query('select count(*)::int n from private.operational_event_amendments')).rows[0]).toEqual({n:1});
});
it('rejects a stale edit after another operator result, without overwriting the newer report',async()=>{
 const a=await payload();const b={...a,request_id:randomUUID(),description:'Primeira conferência já registrada'};await amend(b);
 await expect(amend(a)).rejects.toThrow('context_changed');
 expect((await db.query('select description from operational_events where id=$1',[a.event_id])).rows[0]).toEqual({description:b.description});
});
it('allows report editing after a completed delivery without changing POD, quantities, or final result',async()=>{
 const event=await deliveryEvent();const c=await context(event);expect(c.can_change_type).toBe(false);expect(c.documents).toEqual([{id:i.doc,invoice_number:null}]);
 const graph=async()=>JSON.stringify((await db.query('select (select jsonb_agg(to_jsonb(x)) from delivery_document_outcomes x) outcomes,(select jsonb_agg(to_jsonb(x)) from proof_of_delivery x) proofs,(select jsonb_agg(to_jsonb(x)) from fiscal_documents x) documents')).rows);
 const before=await graph();await amend(await payload(event));expect(await graph()).toBe(before);
 await expect(amend({...await payload(event),event_type:'return'})).rejects.toThrow('use_audited_delivery_correction');
 // The separate native correction command changes the canonical result even after trip completion.
 await correctOperation(db,await correctionPayload(db,stop,'partial_delivery').then(p=>({...p,returned_items:{[i.item]:0.5}})));
 expect((await db.query('select outcome from current_delivery_document_outcomes where fiscal_document_id=$1',[i.doc])).rows[0]).toEqual({outcome:'partial_delivery'});
});
it('does not permit a generic event to fabricate a delivery or redelivery by changing its label',async()=>{
 for(const event_type of ['delivered','partial_delivery','returned','solicitar_reentrega'])await expect(amend({...await payload(),event_type})).rejects.toThrow('use_audited_delivery_correction');
});
it('prevents changing the subtype of a redelivery request, while allowing report corrections',async()=>{
 await db.query(`update operational_events set event_type='outros',report_details='{"event_subtype":"solicitar_reentrega","label":"REENTREGA"}' where id=$1`,[inconsistentResolvedEvent]);
 expect((await context()).can_change_type).toBe(false);await amend(await payload());
 expect((await db.query('select report_details from operational_events where id=$1',[inconsistentResolvedEvent])).rows[0]).toEqual({report_details:{event_subtype:'solicitar_reentrega',label:'REENTREGA'}});
});
it('rejects another tenant, a driver, a revoked operator and a forged actor',async()=>{
 const p=await payload();await expect(context(inconsistentResolvedEvent,i.otherTenant)).rejects.toThrow('not_authorized');
 await expect(amend({...p,actor_id:i.user})).rejects.toThrow('not_authorized');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);await expect(amend({...p,actor_id:i.user})).rejects.toThrow('not_authorized');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);await db.query('update tenant_memberships set active=false where tenant_id=$1 and user_id=$2',[i.tenant,i.operator]);
 await expect(amend(p)).rejects.toThrow('not_authorized');
 expect((await db.query('select count(*)::int n from private.operational_event_amendments')).rows[0]).toEqual({n:0});
});
it('permits active administrators and owners using the same audited contract',async()=>{
 for(const role of ['admin','owner']){
  await db.query('update tenant_memberships set role=$3::app_role where tenant_id=$1 and user_id=$2',[i.tenant,i.operator,role]);
  expect(await amend(await payload())).toMatchObject({confirmed:true,actor_id:i.operator});
 }
 expect((await db.query('select count(*)::int n from private.operational_event_amendments')).rows[0]).toEqual({n:2});
});
it('rejects injected fiscal/status fields and exposes no direct audit writes or anonymous RPC',async()=>{
 await expect(amend({...await payload(),resolved_at:null})).rejects.toThrow('invalid_payload');
 expect((await db.query(`select has_function_privilege('anon','public.amend_operator_event_v1(jsonb)','execute') anon,
 has_table_privilege('authenticated','private.operational_event_amendments','insert') audit_insert,
 has_table_privilege('authenticated','private.operational_event_amendments','update') audit_update`)).rows[0]).toEqual({anon:false,audit_insert:false,audit_update:false});
});

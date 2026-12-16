// @vitest-environment node
import {readFileSync} from 'node:fs';import {randomUUID} from 'node:crypto';import {beforeAll,beforeEach,afterEach,afterAll,expect,it} from 'vitest';import type {PGlite} from '@electric-sql/pglite';
import {createRedeliveryDatabase} from './helpers/redeliveryDatabase';import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';import {ownerStatement} from './helpers/deliveryAttemptDatabase';
let db:PGlite,trip:string;const extra='98000000-0000-4000-8000-000000000001';
beforeAll(async()=>{
 ({db,trip}=await createRedeliveryDatabase());
 await db.exec('create schema if not exists private;create table if not exists auth.users(id uuid primary key);grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;alter table fiscal_documents add column if not exists remitter text');
 await db.query('insert into auth.users(id) values($1),($2) on conflict do nothing',[i.operator,i.user]);
 await db.exec(readFileSync('supabase/migrations/20261216140417_external_delivery_history_groups.sql','utf8'));
},40000);
beforeEach(async()=>{
 await db.exec('begin');await db.query('delete from current_load_items where fiscal_document_id=$1',[i.doc]);
 await db.query("update loads set status='cancelled' where id=$1",[i.load]);await db.query("update dispatch_trips set status='cancelled' where id=$1",[trip]);
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number) values($1,$2,'inbound','confirmed','EXT-QA')",[extra,i.tenant]);
});
afterEach(async()=>{await db.exec('rollback;reset role');});afterAll(async()=>{await db?.close();});
const payload=(ids=[i.doc,extra])=>({tenant_id:i.tenant,request_id:randomUUID(),label:'Histórico de entregas externas QA',external_reference:'EXT-123',document_ids:ids,confirmed_external_delivery:true});
const call=async(p:unknown)=>(await operationRpc<{r:Record<string,unknown>}>(db,'select create_external_delivery_history_v1($1::jsonb) r',[JSON.stringify(p)])).rows[0].r;
const counts=async()=>(await db.query(`select (select count(*)::int from loads) loads,(select count(*)::int from dispatch_trips) trips,
 (select count(*)::int from delivery_document_outcomes) outcomes,(select count(*)::int from proof_of_delivery) proofs,
 (select jsonb_agg(to_jsonb(d) order by id) from dispatch_stop_documents d) allocations,
 (select jsonb_agg(to_jsonb(t) order by id) from dispatch_trips t) trip_rows`)).rows;
it('organizes already delivered notes without an operational load, new attempt, proof or false outcome',async()=>{
 const before=await counts(),p=payload(),ack=await call(p);expect(ack).toMatchObject({mode:'external_history',document_count:2,actor_id:i.operator,request_id:p.request_id});
 expect(await counts()).toEqual(before);expect(await call(p)).toEqual(ack);
 expect((await db.query('select count(*)::int n from fiscal_documents where id=any($1::uuid[]) and load_id is null and status=$2 and external_history_group_id=$3',[p.document_ids,'confirmed',ack.group_id])).rows[0]).toEqual({n:2});
 expect((await db.query('select count(*)::int n from external_delivery_history_groups')).rows[0]).toEqual({n:1});
});
it('keeps an invoice in historical-only state even if a legacy assignment endpoint is called',async()=>{
 await call(payload([extra]));await expect(operationRpc(db,'select assign_fiscal_documents_to_load_v2($1,$2,$3)',[i.tenant,i.load2,[extra]])).rejects.toThrow('external_history_not_operational_cargo');
 expect((await db.query('select count(*)::int n from current_load_items where fiscal_document_id=$1',[extra])).rows[0]).toEqual({n:0});
 await expect(ownerStatement(db,'update fiscal_documents set external_history_group_id=null where id=$1',[extra])).rejects.toThrow('external_history_requires_administrative_review');
});
it('rejects a changed request replay and duplicate or unconfirmed selections',async()=>{
 const p=payload();await call(p);await expect(call({...p,label:'Outra seleção'})).rejects.toThrow('request_payload_mismatch');
 await expect(call({...payload(),document_ids:[extra,extra]})).rejects.toThrow('invalid_document_selection');
 await expect(call({...payload(),confirmed_external_delivery:false})).rejects.toThrow('external_history_confirmation_required');
});
it('atomically rejects documents with a current operational assignment or active trip reference',async()=>{
 await expect(call(payload([extra,i.doc2]))).rejects.toThrow('external_history_document_selection_changed');
 expect((await db.query('select count(*)::int n from external_delivery_history_groups')).rows[0]).toEqual({n:0});
 await db.query("update dispatch_trips set status='in_transit' where id=$1",[trip]);await expect(call(payload())).rejects.toThrow('external_history_document_selection_changed');
});
it('enforces tenant, driver and anonymous command boundaries and operator-only history reading',async()=>{
 await expect(call({...payload(),tenant_id:i.otherTenant})).rejects.toThrow('not_authorized');
 await call(payload());
 expect((await operationRpc<{n:number}>(db,'select count(*)::int n from external_delivery_history_groups')).rows[0]).toEqual({n:1});
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);await expect(call(payload())).rejects.toThrow('not_authorized');
 expect((await operationRpc<{n:number}>(db,'select count(*)::int n from external_delivery_history_groups')).rows[0]).toEqual({n:0});
 expect((await db.query("select has_function_privilege('anon','create_external_delivery_history_v1(jsonb)','execute') allowed")).rows[0]).toEqual({allowed:false});
});
it('registers a batch of 397 synthetic invoices and preserves original status and assignment',async()=>{
 const ids=(await db.query<{id:string}>("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number) select gen_random_uuid(),$1,'inbound','confirmed','HIST-QA-'||n from generate_series(1,397) n returning id",[i.tenant])).rows.map(r=>r.id);
 const before=await counts(),started=Date.now();const ack=await call(payload(ids));
 expect(ack.document_count).toBe(397);expect(await counts()).toEqual(before);
 expect((await db.query('select count(*)::int n from fiscal_documents where external_history_group_id=$1 and load_id is null and status=$2',[ack.group_id,'confirmed'])).rows[0]).toEqual({n:397});
 process.stdout.write('EXTERNAL_HISTORY_397_MS '+(Date.now()-started)+'\n');
},40000);

it('pauses new history creation without breaking committed recovery or history reads',async()=>{
 const p=payload(),ack=await call(p);
 const rollback=readFileSync('docs/qa/external-delivery-history-rollback-2026-12-16.sql','utf8').replace('\nbegin;\n','\n').replace(/\ncommit;\n$/,'\n');
 await db.exec(rollback);expect(await call(p)).toEqual(ack);
 await expect(call({...p,request_id:randomUUID()})).rejects.toThrow('external_history_creation_paused');
 expect((await db.query('select count(*)::int n from external_delivery_history_groups')).rows[0]).toEqual({n:1});
});

// @vitest-environment node
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {beforeAll,beforeEach,afterEach,afterAll,expect,it} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {createRedeliveryDatabase} from './helpers/redeliveryDatabase';
import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';
import {sameAddressDocumentStops} from '@/lib/loads/sameAddressDocumentStop';
import {dispatchPlanning,planningPayload} from './helpers/planningDatabase';
const source=JSON.parse(readFileSync('docs/qa/running-trip-note-source-2026-12-15.json','utf8')) as {proname:string;definition:string}[];
const migration=readFileSync('supabase/migrations/20261215133259_allow_running_trip_note_inclusion.sql','utf8');
const doc='95000000-0000-4000-8000-000000000031';let db:PGlite,stop:string,trip:string;
beforeAll(async()=>{
 ({db,stop,trip}=await createRedeliveryDatabase());
 await db.exec('create schema if not exists private');
 const cancellation=readFileSync('supabase/migrations/20260914200012_audited_planned_trip_cancellation.sql','utf8');
 const cancellationTable=cancellation.indexOf('create table private.dispatch_trip_cancellations(');
 await db.exec(cancellation.slice(cancellationTable,cancellation.indexOf(';',cancellationTable)+1));
 await db.exec('create table if not exists cte_documents(id uuid primary key,tenant_id uuid,status text,load_ids uuid[],fiscal_document_ids uuid[])');
 const fiscal=readFileSync('supabase/migrations/20260922195558_harden_complete_load_creation.sql','utf8');
 await db.exec(fiscal.slice(0,fiscal.indexOf('end $migration$;')+'end $migration$;'.length));
 await db.exec(readFileSync('supabase/migrations/20261130113909_invoice_product_items.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261201113756_planned_fiscal_note_detach.sql','utf8'));
 for(const fn of source)await db.exec(fn.definition+';');
 // Published ACL inspected on 15/12: authenticated has auth USAGE/uid EXECUTE.
 await db.exec('grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated');
 // Match published table ACL for the existing invoker geocoding wrapper.
 await db.exec('grant select,update on dispatch_stops to authenticated');
 await db.exec(`alter table dispatch_stops add column if not exists location_source text,add column if not exists location_address text,
 add column if not exists location_provider text,add column if not exists location_accuracy_m double precision,
 add column if not exists location_confidence double precision,add column if not exists location_resolved_at timestamptz,
 add column if not exists location_resolved_by uuid,add column if not exists location_audit jsonb,add column if not exists geofence_radius_m double precision`);
 await db.exec(migration);
 const detachSource=JSON.parse(readFileSync('docs/qa/running-note-detach-source-2026-12-15.json','utf8')) as {proname:string;definition:string}[];
 await db.exec(detachSource.find(fn=>fn.proname==='_load_document_change_snapshot')!.definition+';');
 const guard=JSON.parse(readFileSync('docs/qa/supplier-stop-inclusion-source-2026-12-15.json','utf8'));
 await db.exec('create schema if not exists finance_private;alter table fiscal_documents add column if not exists supplier_id uuid');
 for(const fn of guard.functions.filter((fn:{schema:string})=>fn.schema==='finance_private'))await db.exec(fn.definition+';');
 for(const ddl of guard.triggers)await db.exec(ddl+';');
},40000);
beforeEach(async()=>{
 await db.exec('begin');
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number,client_id,pallet_count,weight_kg,delivery_meta) select $1,$2,'inbound','confirmed','QA-EXTRA',client_id,1,10,$3::jsonb from fiscal_documents where id=$4",[doc,i.tenant,JSON.stringify({invoice_products:{version:1,items:[{line:1,code:'A',description:'Caixa A',quantity:2,unit:'CX',total:10},{line:2,code:'B',description:'Caixa B',quantity:3,unit:'CX',total:15}]}}),i.doc]);
});
afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>{await db?.close();});
async function context(tenant=i.tenant){return (await operationRpc<{r:{revision:string}}>(db,'select get_load_document_change_context($1,$2,$3) r',[tenant,i.load,[doc]])).rows[0].r;}
async function payload(){return {tenant_id:i.tenant,load_id:i.load,document_ids:[doc],request_id:randomUUID(),action:'attach',revision:(await context()).revision,reason:'Complemento operacional conferido',target_stop:{mode:'new',destination:'Cliente QA adicional',latitude:-16,longitude:-44,client_id:null,location_source:'map_selected'}};}
async function send(p:unknown){
 await db.exec('savepoint submission');
 try{const ack=(await operationRpc<{r:Record<string,unknown>}>(db,'select change_load_documents_v2($1::jsonb) r',[JSON.stringify(p)])).rows[0].r;
 await db.exec('set constraints all immediate;set constraints all deferred;release savepoint submission');return ack;
 }catch(error){await db.exec('rollback to savepoint submission;release savepoint submission');throw error;}
}
it('reproduces the published context lock and allows the same running-trip context after the migration',async()=>{
 const p=await payload();await db.exec(source.find(x=>x.proname==='get_load_document_change_context')!.definition+';');
 await expect(context()).rejects.toThrow('load_locked');await db.exec(migration.replace(/do \$guard\$[\s\S]*?end \$guard\$;/,''));
 expect((await context()).revision).toBe(p.revision);
});
it('includes two products once, preserves the arrived stop and replays the original ACK',async()=>{
 const before=(await db.query('select to_jsonb(s) s from dispatch_stops s where id=$1',[stop])).rows;
 const p=await payload(),ack=await send(p);expect(ack).toMatchObject({added:2,updated:1,document_count:1});expect(await send(p)).toEqual(ack);
 expect((await db.query('select to_jsonb(s) s from dispatch_stops s where id=$1',[stop])).rows).toEqual(before);
 expect((await db.query('select count(*)::int n from current_load_items where fiscal_document_id=$1',[doc])).rows[0]).toEqual({n:2});
 expect((await db.query('select load_id from fiscal_documents where id=$1',[doc])).rows[0]).toEqual({load_id:i.load});
 expect((await db.query('select status,actual_arrival_at,actual_departure_at from dispatch_stops where id=$1',[ack.target_stop_id])).rows[0]).toEqual({status:'pending',actual_arrival_at:null,actual_departure_at:null});
 expect((await db.query('select count(*)::int n from proof_of_delivery where fiscal_document_id=$1',[doc])).rows[0]).toEqual({n:0});
 expect((await db.query('select location_source,geofence_radius_m from dispatch_stops where id=$1',[ack.target_stop_id])).rows[0]).toEqual({location_source:'map_selected',geofence_radius_m:500});
});
it('rejects a stale revision without assigning the note',async()=>{
 const p=await payload();await db.query('update fiscal_documents set weight_kg=11 where id=$1',[doc]);await expect(send(p)).rejects.toThrow('document_change_revision_changed');
 expect((await db.query('select load_id from fiscal_documents where id=$1',[doc])).rows[0]).toEqual({load_id:null});
});
it('does not add a note to an already arrived stop',async()=>{
 const p=await payload();p.target_stop={mode:'existing',stop_id:stop} as unknown as typeof p.target_stop;await expect(send(p)).rejects.toThrow('invalid_replanning_target_stop');
});
it('preserves capacity checks and atomically rolls back products and the new stop',async()=>{
 await db.query('update vehicles set max_weight_kg=1 where id=(select vehicle_id from loads where id=$1)',[i.load]);const p=await payload();
 const count=(await db.query('select count(*)::int n from dispatch_stops')).rows;
 await expect(send(p)).rejects.toThrow('target_load_capacity_exceeded');expect((await db.query('select count(*)::int n from dispatch_stops')).rows).toEqual(count);
 expect((await db.query('select count(*)::int n from current_load_items where fiscal_document_id=$1',[doc])).rows[0]).toEqual({n:0});
});
it('rejects another tenant and the driver actor',async()=>{
 await expect(context(i.otherTenant)).rejects.toThrow('not_authorized');const p=await payload();await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);await expect(send(p)).rejects.toThrow('not_authorized');
});
it('keeps direct deletion locked and does not destroy historical running allocations',async()=>{
 const p=await payload();await send(p);const detach={...p,request_id:randomUUID(),action:'detach',revision:(await context()).revision,target_stop:null};
 await expect(send(detach)).rejects.toThrow('load_locked');expect((await db.query('select count(*)::int n from current_load_items where fiscal_document_id=$1',[doc])).rows[0]).toEqual({n:2});
});
it('rejects completed trips and leaves the note unassigned',async()=>{
 await db.query("update dispatch_trips set status='completed',actual_end_at=clock_timestamp() where id=$1",[trip]);await expect(context()).rejects.toThrow('running_note_active_trip_required');
});
it('can use a pending stop for the same client without changing its position',async()=>{
 await db.query("update dispatch_stops set status='pending',actual_arrival_at=null where id=$1",[stop]);
 const p=await payload();p.target_stop={mode:'existing',stop_id:stop} as unknown as typeof p.target_stop;
 expect(await send(p)).toMatchObject({target_stop_id:stop,added:2});
});
it('rejects a different-client stop and an invoice already allocated to another load',async()=>{
 await db.query("update dispatch_stops set status='pending',actual_arrival_at=null,client_id=null where id=$1",[stop]);
 const p=await payload();p.target_stop={mode:'existing',stop_id:stop} as unknown as typeof p.target_stop;await expect(send(p)).rejects.toThrow('running_note_client_mismatch');
 const other=await payload();other.document_ids=[i.doc2];await expect(send(other)).rejects.toThrow('document_change_revision_changed');
});
it('retains request identity and rejects a changed replay',async()=>{
 const p=await payload();await send(p);await expect(send({...p,reason:'Outro motivo'})).rejects.toThrow('document_change_idempotency_mismatch');
});
it('does not reopen a note with a final delivery result or an on-hold load',async()=>{
 await db.query("update fiscal_documents set status='delivered' where id=$1",[doc]);await expect(send(await payload())).rejects.toThrow('replanning_requires_fiscal_review');
 await db.query("update fiscal_documents set status='confirmed' where id=$1",[doc]);await db.query('update loads set on_hold=true where id=$1',[i.load]);await expect(context()).rejects.toThrow('load_locked');
});
it('keeps private writers inaccessible to API roles',async()=>{
 const rows=(await db.query<{allowed:boolean}>("select has_function_privilege(role,signature,'execute') allowed from unnest(array['anon','authenticated','service_role']) role cross join unnest(array['private.attach_running_note_v1(uuid,uuid,uuid[],text,jsonb,text,text)','private.lock_running_note_graph_v1(uuid,uuid)','private.assert_running_note_graph_v1(uuid,uuid[])']) signature")).rows;
 expect(rows).toHaveLength(9);expect(rows.every(row=>!row.allowed)).toBe(true);
});
it('preserves included data and exact ACK replay after the guarded API rollback',async()=>{
 const p=await payload(),ack=await send(p);await db.exec(readFileSync('docs/qa/running-trip-note-rollback-2026-12-15.sql','utf8'));
 expect(await send(p)).toEqual(ack);expect((await db.query('select count(*)::int n from current_load_items where fiscal_document_id=$1',[doc])).rows[0]).toEqual({n:2});
 await expect(context()).rejects.toThrow('load_locked');
});
it('includes a multi-product invoice at a pending stop of a loading planned trip',async()=>{
 const placeholder='95000000-0000-4000-8000-000000000032';
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number,client_id,pallet_count,weight_kg) select $1,$2,'inbound','confirmed','QA-PLAN',client_id,1,10 from fiscal_documents where id=$3",[placeholder,i.tenant,i.doc]);
 const get=async(d:string)=>(await operationRpc<{r:{revision:string}}>(db,'select get_load_document_change_context($1,$2,$3) r',[i.tenant,i.load2,[d]])).rows[0].r;
 await send({tenant_id:i.tenant,load_id:i.load2,document_ids:[placeholder],request_id:randomUUID(),action:'attach',revision:(await get(placeholder)).revision,reason:'Base sintética de planejamento',target_stop:{mode:'unassigned'}});
 const plan=planningPayload();plan.idempotency_key=randomUUID();plan.load_ids=[i.load2];plan.stops[0].load_ids=[i.load2];plan.stops[0].fiscal_document_ids=[placeholder];
 const plannedTrip=await dispatchPlanning(db,plan);const plannedStop=(await db.query<{id:string}>('select id from dispatch_stops where dispatch_trip_id=$1',[plannedTrip])).rows[0].id;
 await db.query("update loads set status='loading' where id=$1",[i.load2]);
 await db.query('update fiscal_documents set delivery_meta=$1::jsonb where id=$2',[JSON.stringify({invoice_products:{version:1,items:Array.from({length:11},(_,index)=>({line:index+1,code:String(index),description:'Produto QA '+index,quantity:index+1,unit:'CX',total:20}))}}),doc]);
 const p={tenant_id:i.tenant,load_id:i.load2,document_ids:[doc],request_id:randomUUID(),action:'attach',revision:(await get(doc)).revision,reason:'Complemento de 11 produtos',target_stop:{mode:'existing',stop_id:plannedStop}};
 expect(await send(p)).toMatchObject({updated:1,document_count:1,target_stop_id:plannedStop});
 expect((await db.query('select count(*)::int n from current_load_items where fiscal_document_id=$1 and load_id=$2',[doc,i.load2])).rows[0]).toEqual({n:11});
});

it('preserves the real supplier constraint and includes another supplier at a separate stop at the selected address',async()=>{
 await db.query("update dispatch_stops set status='pending',actual_arrival_at=null where id=$1",[stop]);
 await db.query("update fiscal_documents set supplier_id='95000000-0000-4000-8000-000000000041' where id<>$1",[doc]);
 await db.query("update fiscal_documents set supplier_id='95000000-0000-4000-8000-000000000042' where id=$1",[doc]);
 const p=await payload();
 await expect(send({...p,target_stop:{mode:'existing',stop_id:stop}})).rejects.toThrow('finance_delivery_mixed_suppliers');
 expect((await db.query('select load_id from fiscal_documents where id=$1',[doc])).rows[0]).toEqual({load_id:null});
 const raw=(await operationRpc<{r:unknown}>(db,'select get_load_document_change_context($1,$2,$3) r',[i.tenant,i.load,[doc]])).rows[0].r;
 const choice=sameAddressDocumentStops(raw,i.load).find(row=>row.id===stop)!;expect(choice).toBeDefined();
 const next={...p,request_id:randomUUID(),revision:(await context()).revision,target_stop:choice.target};
 const ack=await send(next);expect(ack.target_stop_id).not.toBe(stop);expect(await send(next)).toEqual(ack);
 expect((await db.query('select status,actual_arrival_at,actual_departure_at,latitude::float,longitude::float from dispatch_stops where id=$1',[ack.target_stop_id])).rows[0]).toMatchObject({status:'pending',actual_arrival_at:null,actual_departure_at:null,latitude:choice.target.latitude,longitude:choice.target.longitude});
 expect((await db.query('select count(*)::int n from dispatch_stop_documents where dispatch_stop_id=$1 and fiscal_document_id=$2',[ack.target_stop_id,doc])).rows[0]).toEqual({n:1});
 expect((await db.query('select count(*)::int n from proof_of_delivery where fiscal_document_id=$1',[doc])).rows[0]).toEqual({n:0});
});

const detachMigration=()=>readFileSync('supabase/migrations/20261215203514_detach_unvisited_running_note.sql','utf8');
async function detachSetup(){
 const ack=await send(await payload());
 return {ack,p:{tenant_id:i.tenant,load_id:i.load,document_ids:[doc],request_id:randomUUID(),action:'detach',revision:(await context()).revision,reason:'Nota da zona rural incluída na carga errada',target_stop:null}};
}
it('reproduces the running detach lock, then frees the unvisited note without a redelivery or false outcome',async()=>{
 const {ack,p}=await detachSetup();await expect(send(p)).rejects.toThrow('load_locked');
 const original=(await db.query('select status,actual_start_at,actual_end_at from dispatch_trips where id=$1',[trip])).rows;
 const evidence=(await db.query('select (select count(*)::int from delivery_attempts) attempts,(select count(*)::int from delivery_document_outcomes) outcomes,(select count(*)::int from operational_events) events')).rows;
 await db.exec(detachMigration());const removed=await send(p);
 expect(removed).toMatchObject({action:'detach',removed:2,document_count:1,load_removed:false,retired_stop_ids:[ack.target_stop_id],cancelled_trip_ids:[]});
 expect(await send(p)).toEqual(removed);
 expect((await db.query('select load_id,status,deleted_at,current_delivery_attempt_id from fiscal_documents where id=$1',[doc])).rows[0]).toEqual({load_id:null,status:'confirmed',deleted_at:null,current_delivery_attempt_id:null});
 expect((await db.query('select (select count(*)::int from delivery_attempts) attempts,(select count(*)::int from delivery_document_outcomes) outcomes,(select count(*)::int from operational_events) events')).rows).toEqual(evidence);
 expect((await db.query('select status,actual_start_at,actual_end_at from dispatch_trips where id=$1',[trip])).rows).toEqual(original);
 expect((await db.query('select count(*)::int n from current_dispatch_stop_documents where fiscal_document_id=$1',[doc])).rows[0]).toEqual({n:0});
 expect((await db.query("select count(*)::int n from entity_audit_log where source='document_composition' and new_data->>'correction_kind'='wrong_load_unvisited'")).rows[0]).toEqual({n:1});
 // The same note can be included in the correct planned load through the normal API.
 const revision=(await operationRpc<{r:{revision:string}}>(db,'select get_load_document_change_context($1,$2,$3) r',[i.tenant,i.load2,[doc]])).rows[0].r.revision;
 expect(await send({...p,action:'attach',load_id:i.load2,request_id:randomUUID(),revision,target_stop:{mode:'unassigned'}})).toMatchObject({updated:1,document_count:1});
 expect((await db.query('select load_id from fiscal_documents where id=$1',[doc])).rows[0]).toEqual({load_id:i.load2});
});
it('rejects a stale correction and a modified replay',async()=>{
 const {p}=await detachSetup();await db.exec(detachMigration());await db.query('update fiscal_documents set weight_kg=11 where id=$1',[doc]);
 await expect(send(p)).rejects.toThrow('document_change_revision_changed');
 const current={...p,revision:(await context()).revision};await send(current);
 await expect(send({...current,reason:'Outro motivo'})).rejects.toThrow('document_change_idempotency_mismatch');
});
it.each(['arrived','departed','proof','event','final','nfse'])('does not remove a note requiring review: %s',async kind=>{
 const {ack,p}=await detachSetup();await db.exec(detachMigration());
 if(kind==='arrived')await db.query("update dispatch_stops set status='arrived',actual_arrival_at=clock_timestamp() where id=$1",[ack.target_stop_id]);
 if(kind==='departed')await db.query('update dispatch_stops set actual_departure_at=clock_timestamp() where id=$1',[ack.target_stop_id]);
 if(kind==='proof')await db.query("insert into proof_of_delivery(tenant_id,fiscal_document_id,load_id,proof_type,status) values($1,$2,$3,'receiver_confirmation','pending')",[i.tenant,doc,i.load]);
 if(kind==='event')await db.query("insert into dispatch_events(tenant_id,dispatch_trip_id,dispatch_stop_id,event_type,notes,created_by) values($1,$2,$3,'delivery_note','Conferir registro',$4)",[i.tenant,trip,ack.target_stop_id,i.operator]);
 if(kind==='final')await db.query("update fiscal_documents set status='delivered' where id=$1",[doc]);
 if(kind==='nfse')await db.query('update fiscal_documents set nfse_emitted_at=clock_timestamp() where id=$1',[doc]);
 await expect(send({...p,revision:(await context()).revision})).rejects.toThrow('running_detach_requires_review');
 expect((await db.query('select load_id from fiscal_documents where id=$1',[doc])).rows[0]).toEqual({load_id:i.load});
});
it('keeps the final running-load document and protects private execute privileges',async()=>{
 await db.exec(detachMigration());await db.query("update dispatch_stops set status='pending',actual_arrival_at=null where id=$1",[stop]);
 const docs=(await db.query<{id:string}>('select distinct fiscal_document_id id from current_load_items where load_id=$1',[i.load])).rows.map(row=>row.id);
 const revision=(await operationRpc<{r:{revision:string}}>(db,'select get_load_document_change_context($1,$2,$3) r',[i.tenant,i.load,docs])).rows[0].r.revision;
 await expect(send({tenant_id:i.tenant,load_id:i.load,document_ids:docs,request_id:randomUUID(),action:'detach',reason:'Revisão de toda a composição',revision,target_stop:null})).rejects.toThrow('running_detach_last_document_requires_review');
 const privileges=(await db.query<{allowed:boolean}>("select has_function_privilege(role,'private.detach_unvisited_running_note_v1(uuid,uuid,uuid[],text,text)','execute') allowed from unnest(array['anon','authenticated','service_role']) role")).rows;
 expect(privileges.every(row=>!row.allowed)).toBe(true);
});
it('rejects another company and a driver attempting a running correction',async()=>{
 const {p}=await detachSetup();await db.exec(detachMigration());
 await expect(send({...p,tenant_id:i.otherTenant})).rejects.toThrow('not_authorized');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);await expect(send(p)).rejects.toThrow('not_authorized');
});

it('keeps a shared pending stop active and preserves issued fiscal fields',async()=>{
 await db.query("update dispatch_stops set status='pending',actual_arrival_at=null where id=$1",[stop]);
 const p=await payload();await send({...p,target_stop:{mode:'existing',stop_id:stop}});
 await db.query('update fiscal_documents set cte_emitted_at=clock_timestamp() where id=$1',[doc]);
 const fiscal=(await db.query('select cte_emitted_at,cte_emitted_outbound_id,nfse_emitted_at from fiscal_documents where id=$1',[doc])).rows;
 await db.exec(detachMigration());
 const ack=await send({...p,request_id:randomUUID(),action:'detach',revision:(await context()).revision,target_stop:null});
 expect(ack.retired_stop_ids).toEqual([]);expect((await db.query('select status from dispatch_stops where id=$1',[stop])).rows[0]).toEqual({status:'pending'});
 expect((await db.query('select cte_emitted_at,cte_emitted_outbound_id,nfse_emitted_at from fiscal_documents where id=$1',[doc])).rows).toEqual(fiscal);
});
it('preserves a successful detach ACK when reverting the wrapper to the prior release',async()=>{
 const {p}=await detachSetup();await db.exec(detachMigration());const ack=await send(p);
 await db.exec(readFileSync('docs/qa/running-note-detach-rollback-2026-12-15.sql','utf8'));
 expect(await send(p)).toEqual(ack);expect((await db.query('select load_id from fiscal_documents where id=$1',[doc])).rows[0]).toEqual({load_id:null});
});

it('removes two wrongly assigned notes atomically without changing a shared stop with remaining notes',async()=>{
 const {ack,p}=await detachSetup();const second='95000000-0000-4000-8000-000000000033';
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number,client_id,pallet_count,weight_kg,delivery_meta) select $1,tenant_id,document_type,status,'QA-SECOND',client_id,pallet_count,weight_kg,delivery_meta from fiscal_documents where id=$2",[second,doc]);
 const revision=(await operationRpc<{r:{revision:string}}>(db,'select get_load_document_change_context($1,$2,$3) r',[i.tenant,i.load,[second]])).rows[0].r.revision;
 await send({...p,request_id:randomUUID(),action:'attach',document_ids:[second],revision,target_stop:{mode:'existing',stop_id:ack.target_stop_id}});
 await db.exec(detachMigration());
 const both=(await operationRpc<{r:{revision:string}}>(db,'select get_load_document_change_context($1,$2,$3) r',[i.tenant,i.load,[doc,second]])).rows[0].r.revision;
 expect(await send({...p,document_ids:[doc,second],revision:both})).toMatchObject({document_count:2,removed:4,retired_stop_ids:[ack.target_stop_id]});
 expect((await db.query('select count(*)::int n from fiscal_documents where id=any($1::uuid[]) and load_id is null',[[doc,second]])).rows[0]).toEqual({n:2});
});

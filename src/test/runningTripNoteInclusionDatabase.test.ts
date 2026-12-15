// @vitest-environment node
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {beforeAll,beforeEach,afterEach,afterAll,expect,it} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {createRedeliveryDatabase} from './helpers/redeliveryDatabase';
import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';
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
},40000);
beforeEach(async()=>{
 await db.exec('begin');
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number,client_id,pallet_count,weight_kg,delivery_meta) select $1,$2,'inbound','confirmed','QA-EXTRA',client_id,1,10,$3::jsonb from fiscal_documents where id=$4",[doc,i.tenant,JSON.stringify({invoice_products:{version:1,items:[{line:1,code:'A',description:'Caixa A',quantity:2,unit:'CX',total:10},{line:2,code:'B',description:'Caixa B',quantity:3,unit:'CX',total:15}]}}),i.doc]);
});
afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>{await db?.close();});
async function context(tenant=i.tenant){return (await operationRpc<{r:{revision:string}}>(db,'select get_load_document_change_context($1,$2,$3) r',[tenant,i.load,[doc]])).rows[0].r;}
async function payload(){return {tenant_id:i.tenant,load_id:i.load,document_ids:[doc],request_id:randomUUID(),action:'attach',revision:(await context()).revision,reason:'Complemento operacional conferido',target_stop:{mode:'new',destination:'Cliente QA adicional',latitude:-16,longitude:-44,client_id:null,location_source:'map_selected'}};}
async function send(p:unknown){return (await operationRpc<{r:Record<string,unknown>}>(db,'select change_load_documents_v2($1::jsonb) r',[JSON.stringify(p)])).rows[0].r;}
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

// @vitest-environment node
import {afterAll,afterEach,beforeAll,beforeEach,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import type {PGlite} from '@electric-sql/pglite';
import {createRedeliveryDatabase} from './helpers/redeliveryDatabase';
import {operationIds as i} from './helpers/operationOutcomeDatabase';
const previous=JSON.parse(readFileSync('docs/qa/flexible-delivery-previous-functions.json','utf8')) as Array<{signature:string;definition:string;acl:string}>;
const migration=readFileSync('supabase/migrations/20261205104415_driver_actual_delivery_date.sql','utf8');
let db:PGlite,stop:string;
beforeAll(async()=>{
 ({db,stop}=await createRedeliveryDatabase());
 await db.exec(readFileSync('supabase/migrations/20260830151949_audit_delivery_document_metadata.sql','utf8'));
 await db.exec('alter table proof_of_delivery add column if not exists latitude numeric,add column if not exists longitude numeric,add column if not exists accuracy numeric');
 await db.exec(readFileSync('supabase/migrations/20260910182124_enforce_driver_delivery_gps_and_refusal_evidence.sql','utf8'));
 for(const f of previous){await db.exec(f.definition+';');await db.exec('revoke all on function '+f.signature+' from public,anon,authenticated,service_role;');
  for(const role of ['authenticated','anon','service_role'])if(f.acl.includes(role+'=X/'))await db.exec('grant execute on function '+f.signature+' to '+role);}
 await db.exec(readFileSync('supabase/migrations/20261203184352_driver_flexible_delivery.sql','utf8'));
 await db.exec(migration);
 await db.exec(readFileSync('supabase/migrations/20261205140200_load_note_delivery_dates.sql','utf8'));
},60000);
beforeEach(async()=>{await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);await db.query("update dispatch_stops set status='pending',actual_arrival_at=null where id=$1",[stop]);});
afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>db?.close());
const run=(outcome:string,data:unknown,expected='pending')=>db.query<{result:{event_id:string;replayed:boolean}}>('select public.driver_record_delivery_outcome_without_fiscal_gate_v1($1,$2,$3::jsonb,$4,$5) result',[stop,outcome,JSON.stringify(data),i.request2,expected]);
const details={receiver_name:'Recebedor conferido',notes:'Registro operacional conferido',photo_paths:[]};
it.each(['delivered','partial_delivery'])('records %s without arrival, GPS, signature or image and replays exactly once',async outcome=>{
 const d=outcome==='partial_delivery'?{...details,returned_items:{[i.item]:2}}:details;
 const a=await run(outcome,d);expect(a.rows[0].result.replayed).toBe(false);
 expect((await run(outcome,d)).rows[0].result).toMatchObject({event_id:a.rows[0].result.event_id,replayed:true});
 const p=(await db.query('select status,receiver_name,storage_path,metadata from proof_of_delivery where dispatch_stop_id=$1',[stop])).rows[0];
 expect(p).toMatchObject({status:'missing',receiver_name:details.receiver_name,storage_path:null,metadata:{evidence_mode:'receiver_declaration'}});
 expect((await db.query<{actual_arrival_at:string|null}>('select actual_arrival_at from dispatch_stops where id=$1',[stop])).rows[0].actual_arrival_at).toBeNull();
});
it('still requires receiver and rejects unrelated attached files',async()=>{
 for(const change of [{receiver_name:''},{photo_paths:['another-tenant/forged.jpg']}]){await db.exec('savepoint rejected');await expect(run('delivered',{...details,...change})).rejects.toBeDefined();await db.exec('rollback to savepoint rejected');}
});
it('still rejects stale stop states and another driver',async()=>{
 await db.exec('savepoint stale');await expect(run('delivered',details,'arrived')).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint stale');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);await expect(run('delivered',details)).rejects.toBeDefined();
});
it('keeps item-level partial-return validation',async()=>{
 await expect(run('partial_delivery',{...details,returned_items:{}})).rejects.toBeDefined();
});
it('reapplies the forward without changing the reviewed ACLs',async()=>{
 await db.exec(migration);
 for(const f of previous)expect((await db.query<{acl:string}>('select proacl::text acl from pg_proc where oid=$1::regprocedure',[f.signature])).rows[0].acl).toBe(f.acl);
});

it.each(['delivered','partial_delivery'])('persists the actual day for %s while retaining registration clocks',async outcome=>{
 const date='2026-01-02';
 const d={...details,delivery_date:date,...(outcome==='partial_delivery'?{returned_items:{[i.item]:2}}:{})};
 const a=await run(outcome,d);
 await db.exec('set constraints all immediate');
 const event=(await db.query<{event_at:Date;payload:Record<string,unknown>}>('select event_at,payload from dispatch_events where id=$1',[a.rows[0].result.event_id])).rows[0];
 expect(new Date(event.event_at).getTime()).toBeGreaterThan(new Date(date+'T03:00:00Z').getTime());
 expect(event.payload).toMatchObject({delivery_date:date,delivery_date_precision:'day'});
 const proof=(await db.query<{received_at:Date;metadata:Record<string,unknown>}>('select received_at,metadata from proof_of_delivery where dispatch_stop_id=$1',[stop])).rows[0];
 expect(new Date(proof.received_at).toISOString()).toBe(date+'T03:00:00.000Z');
 expect(proof.metadata.captured_at_source).toBe('server_registration');
 expect(new Date(proof.metadata.captured_at as string).getTime()).toBeGreaterThan(new Date(date+'T03:00:00Z').getTime());
 const history=(await db.query<{occurred_at:Date}>('select occurred_at from delivery_document_outcomes where dispatch_stop_id=$1',[stop])).rows;
 expect(history.length).toBeGreaterThan(0);for(const h of history)expect(new Date(h.occurred_at).toISOString()).toBe(date+'T03:00:00.000Z');
 expect((await db.query<{delivery_meta:Record<string,unknown>}>('select delivery_meta from fiscal_documents where id=$1',[i.doc])).rows[0].delivery_meta).toMatchObject({delivery_date:date,delivery_date_precision:'day'});
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);
 const page=(await db.query<{result:{documents:Array<{id:string;operational_outcome:{outcome:string;occurred_at:string;delivery_date:string;delivery_date_precision:string}}>}}>('select get_load_operational_documents($1,$2) result',[i.tenant,i.load])).rows[0].result;
 const shown=page.documents.find(row=>row.id===i.doc)!.operational_outcome;
 expect(shown).toMatchObject({outcome,delivery_date:date,delivery_date_precision:'day'});
 expect(new Date(shown.occurred_at).toISOString()).toBe(date+'T03:00:00.000Z');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);
 expect((await run(outcome,d)).rows[0].result).toMatchObject({event_id:a.rows[0].result.event_id,replayed:true});
 await expect(run(outcome,{...d,delivery_date:'2026-01-03'})).rejects.toMatchObject({code:'23505'});
});
it.each(['2026-02-30','2099-01-01','2026-1-2',42,null])('rejects invalid delivery date %s atomically',async delivery_date=>{
 await expect(run('delivered',{...details,delivery_date})).rejects.toMatchObject({code:'22023'});
});

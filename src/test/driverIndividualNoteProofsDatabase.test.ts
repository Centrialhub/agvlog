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
 // Full SQL source is reconciled with production. Receipt-index execution is
 // covered by the native fixture; this partial graph lacks the Storage readers.
 const live=JSON.parse(readFileSync('docs/qa/driver-note-proof-previous-functions.json','utf8')) as Array<{signature:string;definition:string}>;
 await db.exec(live.find(f=>f.signature.startsWith('_sync_delivery_receipt_from_proof'))!.definition+';');
 await db.exec(readFileSync('supabase/migrations/20261207150000_driver_individual_note_proofs.sql','utf8'));
 await db.exec('create schema if not exists private');
 await db.exec(readFileSync('supabase/migrations/20261207150500_driver_correction_context.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261207151000_driver_audited_delivery_corrections.sql','utf8'));
},60000);

beforeEach(async()=>{await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);await db.query("update dispatch_stops set status='pending',actual_arrival_at=null where id=$1",[stop]);});
afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>db?.close());
async function run(doc:string|null,request=i.request,data:Record<string,unknown>={}){return (await db.query<{r:Record<string,unknown>}>('select driver_record_delivery_outcome_without_fiscal_gate_v1($1,$2,$3::jsonb,$4,$5) r',[stop,'delivered',JSON.stringify({receiver_name:'Recebedor QA',delivery_date:'2026-01-02',entry_mode:'event',...(doc?{target_document_id:doc}:{}),...data}),request,'pending'])).rows[0].r;}
it('applies only the selected invoice and closes the stop only after both invoices',async()=>{
 const first=await run(i.doc);expect(first.applied_document_ids).toEqual([i.doc]);
 await db.exec('set constraints all immediate;set constraints all deferred');
 expect((await db.query<{status:string}>('select status from fiscal_documents where id=$1',[i.doc2])).rows[0].status).toBe('confirmed');
 expect((await db.query<{status:string}>('select status from dispatch_stops where id=$1',[stop])).rows[0].status).toBe('pending');
 expect((await run(i.doc)).replayed).toBe(true);
 await run(i.doc2,i.request2);
 expect((await db.query<{status:string}>('select status from dispatch_stops where id=$1',[stop])).rows[0].status).toBe('delivered');
 expect((await db.query<{n:number}>('select count(*)::int n from delivery_document_outcomes where dispatch_stop_id=$1',[stop])).rows[0].n).toBe(2);
});
it('requires a photo for Tudo Entregue while event entry permits no photo',async()=>{
 await db.exec('savepoint photo');await expect(run(i.doc,i.request,{entry_mode:'all_delivered'})).rejects.toMatchObject({code:'22023'});await db.exec('rollback to savepoint photo');
 expect((await run(i.doc)).applied_document_ids).toEqual([i.doc]);
});
it('lets the original driver correct a completed note with an immutable version and exact replay',async()=>{
 await run(i.doc);await run(i.doc2,i.request2);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);
 await db.query("select _apply_delivery_admin_patch($1,$2,'{\"rec_canhoto\":true}'::jsonb,'Conferência operacional QA',$3,'operator',null)",[i.tenant,i.doc,'a1000000-0000-4000-8000-000000000088']);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);
 const context=(await db.query<{r:{documents:Array<Record<string,unknown>>}}>('select get_driver_delivery_correction_context_v1($1) r',[stop])).rows[0].r;
 const doc=context.documents.find(d=>d.document_id===i.doc)!;expect(doc).toBeDefined();
 const p={tenant_id:i.tenant,load_id:i.load,document_id:i.doc,stop_id:stop,request_id:'a1000000-0000-4000-8000-000000000099',
  correction_of:doc.correction_of,revision:doc.revision,outcome:'delivered',reason:'Nome e data corrigidos pelo motorista',receiver_name:'Recebedor corrigido',
  occurred_at:'2026-01-03T03:00:00.000Z',delivery_date:'2026-01-03',entry_mode:'event',photo_paths:[],returned_items:{}};
 const correct=()=>db.query<{r:Record<string,unknown>}>('select driver_correct_delivery_outcome_v1($1::jsonb) r',[JSON.stringify(p)]);
 const result=(await correct()).rows[0].r;expect(result.replayed).toBe(false);expect((await correct()).rows[0].r).toMatchObject({event_id:result.event_id,replayed:true});
 const proofs=(await db.query('select is_active,receiver_name from proof_of_delivery where fiscal_document_id=$1 order by version',[i.doc])).rows;
 expect(proofs).toEqual([{is_active:false,receiver_name:'Recebedor QA'},{is_active:true,receiver_name:'Recebedor corrigido'}]);
 expect((await db.query<{n:number}>('select count(*)::int n from delivery_document_corrections')).rows[0].n).toBe(1);
 expect((await db.query<{flag:boolean}>("select (delivery_meta->>'rec_canhoto')::boolean flag from fiscal_documents where id=$1",[i.doc])).rows[0].flag).toBe(false);
 await db.exec('savepoint stale_revision');await expect(db.query('select driver_correct_delivery_outcome_v1($1::jsonb)',[JSON.stringify({...p,request_id:'a1000000-0000-4000-8000-000000000098'})])).rejects.toMatchObject({code:'40001'});await db.exec('rollback to savepoint stale_revision');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);
 await db.exec('savepoint other_actor');await expect(correct()).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint other_actor');
});
it('saves a new canhoto in an audited correction and keeps the other invoice and prior proof unchanged',async()=>{
 await run(i.doc);await run(i.doc2,i.request2);
 const trip=(await db.query<{dispatch_trip_id:string}>('select dispatch_trip_id from dispatch_stops where id=$1',[stop])).rows[0].dispatch_trip_id;
 const original=`${i.tenant}/deliveries/${trip}/${stop}/receipt/original/qa-original.jpg`;
 const processed=`${i.tenant}/deliveries/${trip}/${stop}/receipt/processed/qa-processed.jpg`;
 await db.query("insert into storage.objects(bucket_id,name) values('receipts',$1),('receipts',$2)",[original,processed]);
 const context=(await db.query<{r:{documents:Array<Record<string,unknown>>}}>('select get_driver_delivery_correction_context_v1($1) r',[stop])).rows[0].r;
 const note=context.documents.find(row=>row.document_id===i.doc)!;
 const payload={tenant_id:i.tenant,load_id:i.load,document_id:i.doc,stop_id:stop,request_id:'a1000000-0000-4000-8000-000000000077',
  correction_of:note.correction_of,revision:note.revision,outcome:'delivered',reason:'Atualização do canhoto da nota fiscal',receiver_name:'Recebedor QA',receiver_document:'',
  occurred_at:'2026-01-02T03:00:00.000Z',delivery_date:'2026-01-02',entry_mode:'event',photo_paths:[processed],returned_items:{},
  receipt_evidence:{receipt_original_path:original,receipt_processed_path:processed,receipt_original_hash:'a'.repeat(64),receipt_processed_hash:'b'.repeat(64)}};
 const correct=()=>db.query<{r:Record<string,unknown>}>('select driver_correct_delivery_outcome_v1($1::jsonb) r',[JSON.stringify(payload)]);
 expect((await correct()).rows[0].r).toMatchObject({document_id:i.doc,replayed:false});
 expect((await db.query("select storage_path,status,metadata->>'receipt_original_path' original from proof_of_delivery where fiscal_document_id=$1 and is_active",[i.doc])).rows)
  .toEqual([{storage_path:processed,status:'uploaded',original}]);
 expect((await db.query('select storage_path from proof_of_delivery where fiscal_document_id=$1 and is_active',[i.doc2])).rows).toEqual([{storage_path:null}]);
 expect((await db.query<{n:number}>('select count(*)::int n from proof_of_delivery where fiscal_document_id=$1',[i.doc])).rows[0].n).toBe(2);
 expect((await correct()).rows[0].r.replayed).toBe(true);
 expect((await db.query<{n:number}>('select count(*)::int n from proof_of_delivery where fiscal_document_id=$1',[i.doc])).rows[0].n).toBe(2);
});
it('does not attach one proof to another invoice and rejects foreign scope',async()=>{
 const photo=i.tenant+'/deliveries/'+(await db.query<{dispatch_trip_id:string}>('select dispatch_trip_id from dispatch_stops where id=$1',[stop])).rows[0].dispatch_trip_id+'/'+stop+'/photos/test.jpg';
 await db.query("insert into storage.objects(bucket_id,name) values('receipts',$1)",[photo]);
 await db.exec('savepoint bad');await expect(run(null,i.request,{photo_paths:[photo]})).rejects.toMatchObject({code:'22023'});await db.exec('rollback to savepoint bad');
 await db.exec('savepoint foreign_note');await expect(run('90000000-0000-4000-8000-999999999999')).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint foreign_note');
 await run(i.doc,i.request,{entry_mode:'all_delivered',photo_paths:[photo]});
 expect((await db.query('select fiscal_document_id,storage_path from proof_of_delivery where is_active')).rows).toEqual([expect.objectContaining({fiscal_document_id:i.doc,storage_path:photo})]);
});

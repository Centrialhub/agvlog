// @vitest-environment node
import {createLoadReleaseDatabase} from './helpers/loadReleaseDatabase';
import {afterAll,afterEach,beforeAll,beforeEach,expect,it} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {changeDocuments,documentChangePayload} from './helpers/documentChangesDatabase';
import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';
let db:PGlite;
beforeAll(async()=>{db=await createLoadReleaseDatabase();},60000);
afterAll(async()=>db?.close());
// Financial tables above are only dependency guards in this partial fixture.
// Native CI repeats the command against the full schema, fiscal links and RLS.
beforeEach(async()=>{await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);});
afterEach(async()=>{await db.exec('rollback');});
const l='71000000-0000-4000-8000-000000000001';
async function ready(count=1,target=l){
 await db.query("insert into public.loads(id,tenant_id,load_number,status,version) values($1,$2,'QA-LIBERAR','ready',1)",[target,i.tenant]);
 const docs=(await db.query<{id:string}>("insert into public.fiscal_documents(id,tenant_id,document_type,status,invoice_number,product_summary,pallet_count,weight_kg,value) select gen_random_uuid(),$1,'inbound','confirmed','QA-'||n,'Produto de teste',1,10,123 from generate_series(1,$2::int) n returning id",[i.tenant,count])).rows.map(r=>r.id);
 await changeDocuments(db,{...await documentChangePayload(db,'attach',target,docs),request_id:crypto.randomUUID()});return docs;
}
async function payload(id=l){
 const version=(await db.query<{version:number}>('select version from loads where id=$1',[id])).rows[0].version;
 return {schema_version:1,tenant_id:i.tenant,request_id:crypto.randomUUID(),action:'delete',load_id:id,expected_version:version,reason:'Replanejar todas as notas QA'};
}
const command=async(p:unknown)=>(await operationRpc<{result:{ok:boolean;deleted_load_ids:string[];replayed:boolean}}>(db,'select apply_load_aggregate_command($1::jsonb) result',[JSON.stringify(p)])).rows[0].result;
it('releases 30 invoices atomically, replays once and retains values and history',async()=>{
 const docs=await ready(30),p=await payload();
 expect(await command(p)).toMatchObject({ok:true,deleted_load_ids:[l]});
 expect(await command(p)).toMatchObject({replayed:true});
 const notes=(await db.query<{load_id:string|null;value:string;status:string;deleted_at:null}>('select load_id,value,status,deleted_at from fiscal_documents where id=any($1::uuid[])',[docs])).rows;
 expect(notes).toHaveLength(30);for(const note of notes)expect(note).toMatchObject({load_id:null,value:'123',status:'confirmed',deleted_at:null});
 expect((await db.query<{operational_archived_at:Date|null}>('select operational_archived_at from loads where id=$1',[l])).rows[0].operational_archived_at).toBeTruthy();
 expect((await db.query<{n:number}>('select count(*)::int n from current_load_items where load_id=$1',[l])).rows[0].n).toBe(0);
});
it.each(['departure','payment','stale','foreign'])('preserves all notes on %s rejection',async mode=>{
 const docs=await ready(2),p=await payload();
 if(mode==='departure'){await db.query('update loads set gate_departure_at=clock_timestamp() where id=$1',[l]);p.expected_version=(await payload()).expected_version;}
 if(mode==='payment')await db.query('insert into load_payments(load_id) values($1)',[l]);
 if(mode==='stale')p.expected_version+=999;
 if(mode==='foreign')p.tenant_id=i.otherTenant;
 await expect(command(p)).rejects.toMatchObject({code:mode==='stale'?'40001':mode==='foreign'?'42501':'55000'});
 expect((await db.query<{n:number}>('select count(*)::int n from fiscal_documents where id=any($1::uuid[]) and load_id=$2',[docs,l])).rows[0].n).toBe(2);
 expect((await db.query<{n:number}>('select count(*)::int n from private.operational_load_archives where load_id=$1',[l])).rows[0].n).toBe(0);
});
it('releases a planned trip and clears its load link without deleting its trip history',async()=>{
 const trip=(await db.query<{trip_id:string}>('select trip_id from loads where id=$1',[i.load])).rows[0].trip_id;
 await db.query("update dispatch_trips set status='planned',actual_start_at=null,actual_end_at=null where id=$1",[trip]);
 await db.query("update dispatch_stops set status='pending',actual_arrival_at=null,actual_departure_at=null where dispatch_trip_id=$1",[trip]);
 await db.query("update loads set status='ready',version=1 where id=$1",[i.load]);
 expect(await command(await payload(i.load))).toMatchObject({ok:true,deleted_load_ids:[i.load]});
 expect((await db.query<{trip_id:string|null;operational_archived_at:Date|null}>('select trip_id,operational_archived_at from loads where id=$1',[i.load])).rows[0]).toMatchObject({trip_id:null});
 expect((await db.query<{status:string}>('select status from dispatch_trips where id=$1',[trip])).rows[0].status).toBe('cancelled');
});

it('rolls back the first release when a later load in the batch has a payment',async()=>{
 const second='71000000-0000-4000-8000-000000000002';
 const firstDocs=await ready(2),secondDocs=await ready(2,second);
 const first=await payload(),other=await payload(second);
 await db.query('insert into load_payments(load_id) values($1)',[second]);
 await expect(command({schema_version:1,tenant_id:i.tenant,request_id:crypto.randomUUID(),action:'delete_many',reason:'QA lote indivisível',
  targets:[{load_id:l,expected_version:first.expected_version},{load_id:second,expected_version:other.expected_version}]})).rejects.toMatchObject({code:'55000'});
 for(const [id,docs] of [[l,firstDocs],[second,secondDocs]] as const){
  expect((await db.query<{n:number}>('select count(*)::int n from fiscal_documents where id=any($1::uuid[]) and load_id=$2',[docs,id])).rows[0].n).toBe(2);
  expect((await db.query<{n:number}>('select count(*)::int n from private.operational_load_archives where load_id=$1',[id])).rows[0].n).toBe(0);
 }
});

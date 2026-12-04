// @vitest-environment node
import {readFileSync} from 'node:fs';
import type {PGlite} from '@electric-sql/pglite';
import {afterAll,afterEach,beforeAll,beforeEach,expect,it} from 'vitest';
import {createPortalPrivacyDatabase,localPortalFunction,portalPrivacyIds as i} from './helpers/portalPrivacyDatabase';
const previous=JSON.parse(readFileSync('docs/qa/portal-operational-previous-functions.json','utf8')) as Array<{signature:string;definition:string;acl:string}>;
const wrappers=JSON.parse(readFileSync('docs/qa/portal-operational-wrapper-functions.json','utf8')) as Array<{signature:string;definition:string;acl:string}>;
const permissions=JSON.parse(readFileSync('docs/qa/portal-operational-permission-functions.json','utf8')) as Array<{definition:string}>;
const migration=readFileSync('supabase/migrations/20261203194302_portal_operational_status.sql','utf8');
let db:PGlite;
beforeAll(async()=>{
 db=await createPortalPrivacyDatabase(true);
 // Narrow schema dependencies; all changed reader bodies and permission predicates are real SQL.
 // Full-schema native fixture supplements this test in the hosted Quality gate.
 await db.exec(`create schema if not exists private;
 create table private.portal_cnpj_enrollments(user_id uuid,tenant_id uuid,client_id uuid,cnpj text,activated_at timestamptz);
 alter table clients add column if not exists active boolean default true;
 alter table fiscal_documents add column if not exists pickup_order_id uuid;
 alter table loads add column if not exists operational_archived_at timestamptz,add column if not exists trip_id uuid;
 alter table dispatch_trips add column if not exists created_at timestamptz default now();
 alter table dispatch_stops add column if not exists updated_at timestamptz default now();
 alter table vehicles add column if not exists nickname text;
 alter table proof_of_delivery add column if not exists version integer default 1,add column if not exists retired_at timestamptz;
 create table public.positions_last(tenant_id uuid,vehicle_id uuid,lat double precision,lng double precision,speed double precision,captured_at timestamptz);
 create table public.pickup_orders(tenant_id uuid,status text,remitter_client_id uuid);
 create view public.current_dispatch_stop_documents as select * from public.dispatch_stop_documents;
 create view public.current_delivery_proofs as select * from public.proof_of_delivery where is_active;
 create view public.available_delivery_proofs as select * from public.proof_of_delivery where is_active and status in('uploaded','validated');`);
 const source=readFileSync('supabase/migrations/20261130193154_portal_cnpj_first_access.sql','utf8');
 await db.exec(localPortalFunction('stop_terminal_statuses')+';');
 const start=source.indexOf('create function private.portal_cnpj_document_scope('),end=source.indexOf('$$;',start);
 await db.exec(source.slice(start,end+3));
 for(const p of permissions)await db.exec(p.definition+';');
 for(const f of [...previous,...wrappers]){const signature=f.signature.includes('.')?f.signature:'public.'+f.signature;await db.exec(f.definition+';');await db.exec('revoke all on function '+signature+' from public,anon,authenticated,service_role');for(const role of f.acl.match(/(?:authenticated|service_role)(?==X\/)/g)??[])await db.exec('grant execute on function '+signature+' to '+role);}
 await db.exec(migration);
 await db.exec(readFileSync('supabase/migrations/20261204160806_portal_shipments_paged_read.sql','utf8'));
 await db.query("update fiscal_documents set status='confirmed',issue_date=current_date where id in($1,$2)",[i.doc,i.otherDoc]);
 await db.query("update dispatch_stops set status='pending',actual_arrival_at=null where id=$1",[i.stop]);
},60000);
beforeEach(()=>db.exec('begin'));afterEach(()=>db.exec('rollback'));afterAll(()=>db?.close());
async function read<T>(sql:string,args:unknown[]=[]){await db.exec('savepoint portal_call;set role authenticated');try{const r=await db.query<{value:T}>(sql,args);await db.exec('reset role;release savepoint portal_call');return r.rows[0].value;}catch(e){await db.exec('rollback to savepoint portal_call;release savepoint portal_call');throw e;}}
const summary=()=>read<{in_transit:number;active_loads:number;active_trips:number;in_preparation:number}>('select public.get_client_portal_summary_v2($1,$2) value',[i.tenant,i.client]);
const upcoming=()=>read<Array<{fiscal_document_id:string;public_status:string;driver_name:string|null;vehicle_plate:string|null}>>('select public.get_client_portal_upcoming_deliveries_v2($1,$2,8) value',[i.tenant,i.client]);
const shipments=()=>read<{rows:Array<{fiscal_document_id:string;public_status:string}>;total:number}>('select public.search_client_portal_shipments_v2($1,$2,null,array[\'in_transit\'],null,null,null,null,null,null,50,0) value',[i.tenant,i.client]);
const tracking=()=>read<{items:Array<{documents:Array<{fiscal_document_id:string}>;driver_name:string|null;lat:number|null;trip_id:string}>}>('select public.get_client_portal_tracking_v2($1,$2) value',[i.tenant,i.client]);
it('reflects transit in the summary, upcoming, filter and tracking while the invoice is still confirmed',async()=>{
 expect(await summary()).toMatchObject({in_transit:1,active_loads:1,active_trips:1});
 expect(await upcoming()).toEqual([expect.objectContaining({fiscal_document_id:i.doc,public_status:'in_transit',driver_name:null,vehicle_plate:null})]);
 expect(await shipments()).toMatchObject({total:1,rows:[{fiscal_document_id:i.doc,public_status:'in_transit'}]});
 const t=await tracking();expect(t.items).toHaveLength(1);expect(t.items[0]).toMatchObject({trip_id:i.trip,driver_name:null,lat:null,documents:[{fiscal_document_id:i.doc}]});
});
it('refreshes after trip starts without rewriting fiscal status and does not confuse preparation with road travel',async()=>{
 await db.query("update loads set status='loading' where id=$1",[i.load]);await db.query("update dispatch_trips set status='planned',actual_start_at=null where id=$1",[i.trip]);
 expect(await summary()).toMatchObject({in_transit:0,in_preparation:1,active_trips:0});
 await db.query("update dispatch_trips set status='in_transit',actual_start_at=now() where id=$1",[i.trip]);expect(await summary()).toMatchObject({in_transit:1,active_trips:1});
 expect((await db.query<{status:string}>('select status from fiscal_documents where id=$1',[i.doc])).rows[0].status).toBe('confirmed');
});
it('supports CNPJ remitter access without exposing another issuer sharing the load',async()=>{
 const sourceClient='31000000-0000-4000-8000-000000000003';await db.query("insert into clients(id,tenant_id,tax_id,active) values($1,$2,'14998371003134',true)",[sourceClient,i.tenant]);
 await db.query('update client_portal_access set active=false where user_id=$1',[i.user]);
 await db.query("insert into client_portal_access(tenant_id,user_id,client_id,access_type,active) values($1,$2,$3,'remitter',true)",[i.tenant,i.user,sourceClient]);
 await db.query("insert into private.portal_cnpj_enrollments values($1,$2,$3,'14998371003134',now())",[i.user,i.tenant,sourceClient]);
 await db.query("update fiscal_documents set remitter_cnpj=case when id=$1 then '14998371003134' else '14998371003215' end",[i.doc]);
 const s=await read<{in_transit:number}>('select public.get_client_portal_summary_v2($1,$2) value',[i.tenant,sourceClient]);expect(s.in_transit).toBe(1);
 const t=await read<{items:Array<{documents:Array<{fiscal_document_id:string}>}>}>('select public.get_client_portal_tracking_v2($1,$2) value',[i.tenant,sourceClient]);
 expect(t.items).toHaveLength(1);expect(t.items[0].documents).toEqual([expect.objectContaining({fiscal_document_id:i.doc})]);expect(JSON.stringify(t)).not.toContain(i.otherDoc);
});
it('does not duplicate notes when an allocation appears twice and keeps denied client scope denied',async()=>{
 await db.query('insert into dispatch_stop_documents(tenant_id,dispatch_stop_id,fiscal_document_id,load_id) values($1,$2,$3,$4)',[i.tenant,i.stop,i.doc,i.load]);
 expect((await upcoming()).length).toBe(1);expect((await shipments()).total).toBe(1);
 await expect(read('select public.get_client_portal_summary_v2($1,$2) value',[i.otherTenant,i.otherClient])).rejects.toBeDefined();
});
it('resolves the started trip in the detail even without a stop allocation',async()=>{
 await db.query('delete from dispatch_stop_documents where fiscal_document_id=$1',[i.doc]);
 const detail=await read<{document:{public_status:string};trip:{id:string;driver_phone:null}}>('select public.get_client_portal_shipment_detail_v2($1) value',[i.doc]);
 expect(detail).toMatchObject({document:{public_status:'in_transit'},trip:{id:i.trip,driver_phone:null}});
});
it('does not promote another client critical occurrence into this shipment status',async()=>{
 await db.query("update operational_events set severity='critical' where fiscal_document_id=$1",[i.otherDoc]);
 expect((await upcoming())[0].public_status).toBe('in_transit');
 const detail=await read<{document:{public_status:string}}>('select public.get_client_portal_shipment_detail_v2($1) value',[i.doc]);expect(detail.document.public_status).toBe('in_transit');
});
it('removes completed client cargo from tracking and keeps a missing receipt pending',async()=>{
 await db.query("update fiscal_documents set status='delivered' where id=$1",[i.doc]);
 expect(await summary()).toMatchObject({in_transit:0,delivered:1,pending_pod:1,active_trips:0});
 expect(await upcoming()).toEqual([]);expect((await tracking()).items).toEqual([]);
});
it('exposes permitted vehicle positions only as a valid coordinate pair',async()=>{
 await db.query('update client_portal_access set can_view_vehicle_live=true,can_view_driver_contact=true where client_id=$1',[i.client]);
 await db.query('insert into positions_last values($1,$2,-15.8,-43.3,10,now())',[i.tenant,i.vehicle]);
 const first=await tracking();expect(first.items[0]).toMatchObject({driver_name:'Motorista protegido',lat:-15.8});
 await db.query('update positions_last set lat=999');expect((await tracking()).items[0].lat).toBeNull();
});

it('keeps all page fields equivalent to the previous reader for small authorized datasets',async()=>{
 const next=(await db.query<{definition:string}>("select pg_get_functiondef('public.search_client_portal_shipments_v2(uuid,uuid,text,text[],date,date,text,text,boolean,boolean,integer,integer)'::regprocedure) definition")).rows[0].definition;
 const old=(JSON.parse(readFileSync('docs/qa/portal-shipments-timeout-before.json','utf8')) as {definition:string}).definition;
 for(const filter of [null,['in_transit'],['delivered'],['loading'],[]]){
  await db.exec(old);const before=await read('select public.search_client_portal_shipments_v2($1,$2,null,$3::text[]) value',[i.tenant,i.client,filter]);
  await db.exec(next);const after=await read('select public.search_client_portal_shipments_v2($1,$2,null,$3::text[]) value',[i.tenant,i.client,filter]);expect(after).toEqual(before);
 }
});
it('enriches only 50 visible page rows despite thousands of unrelated invoices',async()=>{
 await db.query("insert into fiscal_documents(id,tenant_id,client_id,document_type,status,invoice_number,issue_date) select md5('portal-scale-'||n)::uuid,$1,case when n<=200 then $2::uuid else $3::uuid end,'inbound','confirmed','SCALE-'||n,current_date from generate_series(1,2200)n",[i.tenant,i.client,i.otherClient]);
 await db.exec("create sequence public.portal_status_counter;alter function public.get_public_shipment_status(uuid) rename to portal_status_scale_original;create function public.get_public_shipment_status(d uuid) returns text language plpgsql stable security definer set search_path='' as $$begin perform nextval('public.portal_status_counter');return public.portal_status_scale_original(d);end;$$;revoke all on function public.get_public_shipment_status(uuid) from public,anon,authenticated");
 const first=await read<{total:number;rows:Array<{fiscal_document_id:string;value:null}>}>('select public.search_client_portal_shipments_v2($1,$2) value',[i.tenant,i.client]);
 expect(first.total).toBe(201);expect(first.rows).toHaveLength(50);expect(first.rows.every(r=>r.value===null)).toBe(true);
 expect((await db.query<{last_value:number}>('select last_value from public.portal_status_counter')).rows[0].last_value).toBe(50);
 const second=await read<{total:number;rows:Array<{fiscal_document_id:string}>}>('select public.search_client_portal_shipments_v2($1,$2,null,null,null,null,null,null,null,null,50,50) value',[i.tenant,i.client]);
 expect(second.total).toBe(201);expect(second.rows).toHaveLength(50);expect(second.rows.some(r=>first.rows.some(p=>p.fiscal_document_id===r.fiscal_document_id))).toBe(false);
});
it('matches the published authorization for every grant type, normalized CNPJ and inactive clients',async()=>{
 const source='31000000-0000-4000-8000-000000000003';
 await db.query("insert into clients(id,tenant_id,tax_id,active) values($1,$2,'14.998.371/0031-34',true)",[source,i.tenant]);
 await db.query('update client_portal_access set active=false where user_id=$1',[i.user]);
 await db.query("insert into client_portal_access(tenant_id,user_id,client_id,access_type,active,can_view_financial) values($1,$2,$3,'remitter',true,true)",[i.tenant,i.user,source]);
 await db.query("update fiscal_documents set remitter_cnpj='14998371003134' where id=$1",[i.doc]);
 await db.query("update fiscal_documents set recipient_cnpj='14.998.371/0031-34' where id=$1",[i.otherDoc]);
 // Compare all fields with distinct sort keys; ties now deliberately use the ID.
 await db.query("update fiscal_documents set updated_at=case when id=$1 then now() else now()-interval '1 second' end",[i.doc]);
 const next=(await db.query<{definition:string}>("select pg_get_functiondef('public.search_client_portal_shipments_v2(uuid,uuid,text,text[],date,date,text,text,boolean,boolean,integer,integer)'::regprocedure) definition")).rows[0].definition;
 const old=(JSON.parse(readFileSync('docs/qa/portal-shipments-timeout-before.json','utf8')) as {definition:string}).definition;
 for(const enrolled of [false,true]){
  if(enrolled)await db.query("insert into private.portal_cnpj_enrollments values($1,$2,$3,'14998371003134',now())",[i.user,i.tenant,source]);
  for(const active of [true,false]){
   await db.query('update clients set active=$1 where id=$2',[active,source]);
   for(const type of ['viewer','remitter','recipient','full','financial','documents_only']){
    await db.query('update client_portal_access set access_type=$1 where client_id=$2',[type,source]);
    for(const selected of [null,source]){
     await db.exec(old);const before=await read('select public.search_client_portal_shipments_v2($1,$2) value',[i.tenant,selected]);
     await db.exec(next);const after=await read('select public.search_client_portal_shipments_v2($1,$2) value',[i.tenant,selected]);expect(after).toEqual(before);
    }
   }
  }
 }
});

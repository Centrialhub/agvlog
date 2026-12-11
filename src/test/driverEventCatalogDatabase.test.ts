// @vitest-environment node
import {beforeAll,beforeEach,afterAll,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import type {PGlite} from '@electric-sql/pglite';
import {createDeliveryDatabase,seedDelivery,deliveryIds as i} from './helpers/deliveryDatabase';
const admin='10000000-0000-4000-8000-000000000001',other='20000000-0000-4000-8000-000000000099',event='c0000000-0000-4000-8000-000000000001';
let db:PGlite;
async function identity(user=i.user,tenant=i.tenant){
 await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('test.tenant',$2,false)",[user,tenant]);await db.exec('set role authenticated');
}
const save=(label='Aguardando descarga',revision=0,enabled=true,tenant=i.tenant)=>db.query('select public.save_driver_event_catalog_v1($1,$2,$3,$4,$5) result',[tenant,event,label,enabled,revision]);
const details=(custom=false)=>({event_label:custom?'Aguardando descarga':'SOLICITAR REENTREGA',event_subtype:custom?`custom:${event}`:'solicitar_reentrega',...(custom?{catalog_event_id:event}:{}),target_document_id:i.doc,notes:'Cliente solicitou uma nova tentativa amanhã',photo_paths:[] as string[]});
const record=(custom=false,payload=details(custom),request=i.request)=>db.query('select public.driver_record_catalog_event_v1($1,$2,$3,$4) result',[i.stop,custom?event:null,JSON.stringify(payload),request]);
beforeAll(async()=>{
 db=await createDeliveryDatabase();
 await db.exec('alter table public.operational_events add column created_at timestamptz default now(),add column resolved_at timestamptz;');
 await db.exec(`create schema private;create table tenants(id uuid primary key);insert into tenants values('${i.tenant}'),('${other}');
 create table tenant_memberships(tenant_id uuid,user_id uuid,role text,active boolean);
 insert into tenant_memberships values('${i.tenant}','${admin}','admin',true),('${i.tenant}','${i.user}','driver',true);
 create function private.is_request_tenant_member(t uuid) returns boolean language sql security definer as $$select t=nullif(current_setting('test.tenant',true),'')::uuid and exists(select 1 from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active)$$;
 create function public.is_tenant_admin(t uuid) returns boolean language sql security definer as $$select exists(select 1 from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active and role in ('owner','admin'))$$;
 grant usage on schema private,auth to authenticated;`);
 await db.exec(readFileSync('supabase/migrations/20261211144157_driver_event_catalog.sql','utf8'));
},30000);
beforeEach(async()=>{await db.exec('reset role;truncate driver_event_catalog');await seedDelivery(db);await identity();});
afterAll(async()=>{await db?.close();});
it('creates, replays and disables a catalog entry with stale revision protection',async()=>{
 await identity(admin);expect((await save()).rows[0]).toMatchObject({result:{label:'Aguardando descarga',revision:1}});
 expect((await save()).rows[0]).toMatchObject({result:{revision:1}});
 await save('Aguardando descarga',1,false);
 await expect(save('Alterado',0)).rejects.toMatchObject({code:'40001'});
 await identity();expect((await db.query('select * from driver_event_catalog')).rows).toHaveLength(0);
 await identity(admin);expect((await db.query('select * from driver_event_catalog')).rows).toHaveLength(1);
});
it('denies driver writes, anonymous execution and cross-tenant management',async()=>{
 await expect(save()).rejects.toMatchObject({code:'42501'});
 await expect(db.query("insert into driver_event_catalog values($1,$2,'Teste',true,1,$3,now())",[event,i.tenant,i.user])).rejects.toMatchObject({code:'42501'});
 await identity(admin);await expect(save('Evento',0,true,other)).rejects.toMatchObject({code:'42501'});
 await expect(save('ENTREGUE')).rejects.toMatchObject({code:'22023'});
 await db.exec('reset role;set role anon');await expect(save()).rejects.toMatchObject({code:'42501'});
 await expect(record()).rejects.toMatchObject({code:'42501'});
});
it('records a redelivery request on a closed trip without changing its outcome or reopening it',async()=>{
 await db.exec("reset role;update dispatch_trips set status='completed';update dispatch_stops set status='returned'");await identity();
 const first=(await record()).rows[0];expect(first).toMatchObject({result:{replayed:false}});
 expect((await record()).rows[0]).toMatchObject({result:{replayed:true}});
 await db.exec('reset role');
 expect((await db.query('select status from dispatch_trips')).rows).toEqual([{status:'completed'}]);
 expect((await db.query('select status from dispatch_stops')).rows).toEqual([{status:'returned'}]);
 expect((await db.query('select report_details from operational_events')).rows[0]).toMatchObject({report_details:{label:'SOLICITAR REENTREGA',target_document_id:i.doc}});
 expect((await db.query('select * from proof_of_delivery')).rows).toHaveLength(0);
});
it('keeps an immutable custom event replay valid after admin deactivation',async()=>{
 await identity(admin);await save();await identity();await record(true);
 await identity(admin);await save('Aguardando descarga',1,false);await identity();
 expect((await record(true)).rows[0]).toMatchObject({result:{replayed:true}});
 await expect(record(true,details(true),'a0000000-0000-4000-8000-000000000002')).rejects.toThrow('event_catalog_unavailable');
});
it('rejects a forged label, unrelated document and another driver identity',async()=>{
 await expect(record(false,{...details(),event_label:'Falso'})).rejects.toThrow('event_catalog_changed');
 await expect(record(false,{...details(),target_document_id:i.doc2})).rejects.toThrow('event_document_not_in_stop');
 await identity('10000000-0000-4000-8000-000000000099');await expect(record()).rejects.toMatchObject({code:'42501'});
});
it('does not accept a photo outside the selected stop and preserves idempotency scope',async()=>{
 await expect(record(false,{...details(),photo_paths:['other-tenant/photo.jpg']})).rejects.toThrow('event_photo_not_in_stop');
 await record();
 await expect(record(false,{...details(),notes:'Outra solicitação'})).rejects.toMatchObject({code:'23505'});
});
it('uses the bounded alert index without scanning ordinary completed deliveries',async()=>{
 await db.exec(`reset role;
 insert into operational_events(tenant_id,event_type,payload,created_at) select '${i.tenant}','delivered','{"source":"driver_app"}'::jsonb,now() from generate_series(1,2000);
 insert into operational_events(tenant_id,event_type,payload,created_at) select '${i.tenant}','partial_delivery','{"source":"driver_app"}'::jsonb,now()+n*interval '1 second' from generate_series(1,10) n;
 insert into operational_events(tenant_id,event_type,payload,created_at) values('${other}','partial_delivery','{"source":"driver_app"}'::jsonb,now());analyze operational_events;`);
 const query="select id from operational_events where tenant_id=$1 and resolved_at is null and payload->>'source'='driver_app' and event_type<>'delivered' order by created_at desc,id desc limit 30";
 expect((await db.query(query,[i.tenant])).rows).toHaveLength(10);
 expect(JSON.stringify((await db.query('explain (format json) '+query,[i.tenant])).rows)).toContain('operational_events_driver_alerts_idx');
});

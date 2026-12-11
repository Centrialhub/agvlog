// @vitest-environment node
import {readFileSync} from 'node:fs';
import {afterAll,afterEach,beforeAll,beforeEach,expect,it} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {createRedeliveryDatabase} from './helpers/redeliveryDatabase';
import {seedUndelivered} from './helpers/deliveryAttemptDatabase';
import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';
let db:PGlite,stop:string,trip:string;
const event='f1000000-0000-4000-8000-000000000001',request='f1000000-0000-4000-8000-000000000002';
beforeAll(async()=>{
  ({db,stop,trip}=await createRedeliveryDatabase());
  await db.exec(`create schema if not exists private;
    alter table operational_events add column if not exists report_details jsonb;
    create or replace function private.is_request_tenant_member(t uuid) returns boolean language sql as
    'select exists(select 1 from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active)';`);
  await db.exec(readFileSync('supabase/migrations/20261211184552_approve_driver_redelivery.sql','utf8'));
},30000);
beforeEach(async()=>{
  await db.exec('begin');
  await db.query("update tenant_memberships set role='admin' where tenant_id=$1 and user_id=$2",[i.tenant,i.operator]);
  await db.query(`insert into operational_events(id,tenant_id,load_id,dispatch_trip_id,dispatch_stop_id,fiscal_document_id,
    event_type,severity,description,payload,report_details,created_by) values($1,$2,$3,$4,$5,$6,'other','medium','Solicitação QA',
    '{"source":"driver_app"}','{"event_subtype":"solicitar_reentrega"}',$7)`,[event,i.tenant,i.load,trip,stop,i.doc,i.user]);
});
afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>{await db?.close();});
async function context(){return (await operationRpc<{c:Record<string,unknown>}>(db,'select get_driver_redelivery_approval_context_v1($1,$2) c',[i.tenant,event])).rows[0].c;}
async function payload(){const c=await context();return {tenant_id:i.tenant,event_id:event,request_id:request,revision:c.revision,reason:'Autorizada nova programação QA',confirmed_not_delivered:true,
  items:((c.items??[]) as Array<Record<string,unknown>>).map(row=>({source_item_id:row.id,item_description:'Saldo QA',pallet_count:1,weight_kg:12,volume_m3:0.5}))};}
async function approve(p:unknown){return (await operationRpc<{r:Record<string,unknown>}>(db,'select approve_driver_redelivery_v1($1::jsonb) r',[JSON.stringify(p)])).rows[0].r;}
it('releases an unfinalized note into the existing planning pool and resolves the request atomically',async()=>{
  expect(await context()).toMatchObject({mode:'whole_document',can_approve:true});
  expect(await approve(await payload())).toMatchObject({document_id:i.doc,status:'approved',load_id:null,available_for_planning:true});
  expect((await db.query('select load_id,status from fiscal_documents where id=$1',[i.doc])).rows[0]).toEqual({load_id:null,status:'confirmed'});
  expect((await db.query('select resolved_at is not null resolved from operational_events where id=$1',[event])).rows[0]).toEqual({resolved:true});
});
it('uses the native undelivered-balance attempt and preserves the old outcome',async()=>{
  await seedUndelivered(db,stop);
  expect(await context()).toMatchObject({mode:'balance',can_approve:true});
  await approve(await payload());
  expect((await db.query('select count(*)::int n from delivery_attempts')).rows[0]).toEqual({n:1});
  expect((await db.query('select count(*)::int n from delivery_document_outcomes where fiscal_document_id=$1',[i.doc])).rows[0]).toEqual({n:1});
});
it('replays the same approval without duplicating attempts and rejects a second command',async()=>{
  await seedUndelivered(db,stop);const p=await payload();const first=await approve(p);
  expect(await approve(p)).toEqual(first);
  await expect(approve({...p,request_id:'f1000000-0000-4000-8000-000000000003'})).rejects.toThrow('already_approved');
  expect(await context()).toMatchObject({approved:true});
});
it('rolls back approval resolution if the native release rejects the item balance',async()=>{
  await seedUndelivered(db,stop);const p=await payload();
  await expect(approve({...p,confirmed_not_delivered:false})).rejects.toThrow('invalid_redelivery_approval');
  await expect(approve({...p,items:[]})).rejects.toThrow();
  expect((await db.query('select resolved_at from operational_events where id=$1',[event])).rows[0]).toEqual({resolved_at:null});
  expect((await db.query('select count(*)::int n from private.driver_redelivery_approvals')).rows[0]).toEqual({n:0});
});
it('rejects stale review and keeps fiscal restrictions of the native redelivery writer',async()=>{
  const p=await payload();await db.query("update operational_events set description='Alterado após revisão QA' where id=$1",[event]);
  await expect(approve(p)).rejects.toThrow('context_changed');
  await seedUndelivered(db,stop);await db.query('update fiscal_documents set cte_emitted_at=clock_timestamp() where id=$1',[i.doc]);
  expect(await context()).toMatchObject({can_approve:false,blocking_reason:'redelivery_requires_fiscal_review'});
});
it('requires an active admin of the tenant and exposes no anonymous writer or direct approval table access',async()=>{
  await expect(operationRpc(db,'select get_driver_redelivery_approval_context_v1($1,$2)',[i.otherTenant,event])).rejects.toThrow('not_authorized');
  await db.query("update tenant_memberships set role='operator' where tenant_id=$1 and user_id=$2",[i.tenant,i.operator]);
  await expect(context()).rejects.toThrow('not_authorized');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);
  await expect(context()).rejects.toThrow('not_authorized');
  expect((await db.query("select has_function_privilege('anon','public.approve_driver_redelivery_v1(jsonb)','execute') writer,has_table_privilege('authenticated','private.driver_redelivery_approvals','select') direct")).rows[0]).toEqual({writer:false,direct:false});
});

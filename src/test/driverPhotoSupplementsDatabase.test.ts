import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll,afterAll,beforeEach,afterEach,expect,it,vi } from 'vitest';
vi.hoisted(async()=>{const {Blob,File}=await import('node:buffer');vi.stubGlobal('Blob',Blob);vi.stubGlobal('File',File);});
const t='10000000-0000-4000-8000-000000000001',otherT='10000000-0000-4000-8000-000000000002';
const driver='20000000-0000-4000-8000-000000000001',load='30000000-0000-4000-8000-000000000001',doc='40000000-0000-4000-8000-000000000001';
const actor='50000000-0000-4000-8000-000000000001',other='50000000-0000-4000-8000-000000000003',admin='50000000-0000-4000-8000-000000000004';
const request='60000000-0000-4000-8000-000000000001';const path=[t,'load-photo-supplements',actor,load,doc,request,'photo.jpg'].join('/');
let db:PGlite;
beforeAll(async()=>{db=new PGlite();await db.exec(`
 create role authenticated;create role anon;create role service_role bypassrls;
 create schema auth;create schema storage;create schema private;grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table tenants(id uuid primary key);create table drivers(id uuid primary key,tenant_id uuid,user_id uuid,active boolean default true);
 create table tenant_memberships(tenant_id uuid,user_id uuid,role text,active boolean default true);
 create table loads(id uuid primary key,tenant_id uuid,load_number text,driver_id uuid,status text);
 create table fiscal_documents(id uuid primary key,tenant_id uuid,load_id uuid,invoice_number text,recipient text,status text,document_type text default 'inbound',deleted_at timestamptz);
 create table delivery_document_outcomes(id int,status text);create table proof_of_delivery(id int,status text);
 create table storage.objects(bucket_id text,name text,metadata jsonb);
 create function private.is_request_tenant_member(t uuid) returns boolean language sql stable security definer as $$select t=nullif(current_setting('app.active_tenant',true),'')::uuid and exists(select 1 from public.tenant_memberships m where m.tenant_id=t and m.user_id=auth.uid() and m.active)$$;
 create function public.current_driver_id(t uuid) returns uuid language sql stable security definer as $$select d.id from public.drivers d where d.tenant_id=t and d.user_id=auth.uid() and d.active and exists(select 1 from public.tenant_memberships m where m.tenant_id=t and m.user_id=auth.uid() and m.active)$$;
 create function public.is_tenant_operator_or_admin(t uuid) returns boolean language sql stable security definer as $$select exists(select 1 from public.tenant_memberships m where m.tenant_id=t and m.user_id=auth.uid() and m.role='operator' and m.active)$$;
 insert into tenants values('${t}'),('${otherT}');
 insert into drivers values('${driver}','${t}','${actor}',true),('20000000-0000-4000-8000-000000000003','${t}','${other}',true);
 insert into tenant_memberships values('${t}','${actor}','driver',true),('${t}','${other}','driver',true),('${t}','${admin}','operator',true);
 insert into loads values('${load}','${t}','0963','${driver}','delivered');
 insert into fiscal_documents values('${doc}','${t}','${load}','123','Cliente QA','delivered','inbound',null);
 insert into delivery_document_outcomes values(1,'delivered');insert into proof_of_delivery values(1,'uploaded');
 `);await db.exec('create schema storage_evidence_private;');await db.exec(readFileSync('docs/qa/driver-photo-retention-source-2026-12-18.sql','utf8'));await db.exec(readFileSync('supabase/migrations/20261218183607_driver_load_photo_supplements.sql','utf8'));await db.exec(readFileSync('supabase/migrations/20261218183851_enforce_photo_supplement_active_tenant.sql','utf8'));
 await db.query("insert into driver_photo_private.load_access(tenant_id,load_id,driver_id,reason,requested_via,expires_at) values($1,$2,$3,'Completar foto solicitada','fixture',clock_timestamp()+interval '7 days')",[t,load,driver]);
 await db.query("insert into storage.objects values('receipts',$1,'{\"mimetype\":\"image/jpeg\",\"size\":100}')",[path]);
},20000);
afterAll(async()=>{await db?.close();vi.unstubAllGlobals();});beforeEach(async()=>{await db.exec("begin;set app.active_tenant='"+t+"';");});afterEach(async()=>{await db.exec('rollback;reset role');});
async function call(sql:string,args:unknown[],who=actor){await db.exec('savepoint rpc');try{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who]);await db.exec('set role authenticated');const value=(await db.query<{result:Record<string,unknown>}>(sql,args)).rows[0].result;await db.exec('reset role;release savepoint rpc');return value;}catch(e){await db.exec('rollback to savepoint rpc;reset role;release savepoint rpc');throw e;}}
const payload=()=>({tenant_id:t,load_id:load,document_id:doc,request_id:request,path});
const register=(p=payload(),who=actor)=>call('select register_driver_load_photo_supplement($1::jsonb) result',[JSON.stringify(p)],who);
const context=(tenant=t,id:string|null=null,who=actor)=>call('select get_driver_load_photo_supplements($1,$2) result',[tenant,id],who);
async function unchanged(){return (await db.query(`select jsonb_build_object('loads',(select jsonb_agg(to_jsonb(x)) from loads x),'docs',(select jsonb_agg(to_jsonb(x)) from fiscal_documents x),'outcomes',(select jsonb_agg(to_jsonb(x)) from delivery_document_outcomes x),'proofs',(select jsonb_agg(to_jsonb(x)) from proof_of_delivery x)) value`)).rows[0];}
it('exposes the explicitly granted load even when completed and appends a photo without changing any previous delivery state',async()=>{
 const before=await unchanged();const ctx=await context();expect(ctx).toMatchObject({tenant_id:t,actor_id:actor,loads:[{id:load,can_upload:true,documents:[{id:doc,status:'delivered',photos:[]}]}]});
 const ack=await register();expect(ack).toMatchObject({request_id:request,document_id:doc,status:'confirmed',delivery_outcomes_preserved:true});expect(await unchanged()).toEqual(before);expect((await db.query('select storage_evidence_private.is_retained($1,$2,$3) retained',['receipts',path,t])).rows[0]).toEqual({retained:true});
 expect(await context(t,load,admin)).toMatchObject({loads:[{documents:[{photos:[{path}]}]}]});
});
it('replays the same UUID without another photo and rejects a different body under that UUID',async()=>{
 expect(await register()).toEqual(await register());expect((await db.query('select count(*)::int n from driver_photo_private.photos')).rows[0]).toEqual({n:1});
 await expect(register({...payload(),path:path+'changed'})).rejects.toThrow('supplement_request_mismatch');
});
it('denies another driver, another tenant and anonymous execution',async()=>{
 expect(await context(t,null,other)).toMatchObject({loads:[]});await expect(register(payload(),other)).rejects.toThrow('photo_access_denied');await expect(context(otherT)).rejects.toThrow('photo_access_denied');
 const access=await db.query("select has_function_privilege('anon','public.register_driver_load_photo_supplement(jsonb)','execute') allowed");expect(access.rows[0]).toEqual({allowed:false});
});
it('denies expired access while preserving the uploaded photo for operational review',async()=>{
 await register();await db.exec("update driver_photo_private.load_access set opened_at=now()-interval '8 days',expires_at=now()-interval '1 day'");
 expect(await context()).toMatchObject({loads:[]});await expect(register()).rejects.toThrow('photo_access_denied');expect(await context(t,load,admin)).toMatchObject({loads:[{documents:[{photos:[{path}]}]}]});
});
it('rejects missing files, changed documents, foreign paths and extra payload fields',async()=>{
 await db.query('delete from storage.objects where name=$1',[path]);await expect(register()).rejects.toThrow('supplement_upload_missing');
 await expect(register({...payload(),path:otherT+'/photo.jpg'})).rejects.toThrow('invalid_supplement_path');
 await expect(call('select register_driver_load_photo_supplement($1::jsonb) result',[JSON.stringify({...payload(),status:'delivered'})])).rejects.toThrow('invalid_supplement_payload');
 await db.exec("update fiscal_documents set deleted_at=now()");await expect(register()).rejects.toThrow('supplement_document_changed');
});
it('does not expose direct writes or permit mutation of an accepted supplementary photo',async()=>{
 await register();expect((await db.query("select has_table_privilege('authenticated','driver_photo_private.photos','insert') allowed")).rows[0]).toEqual({allowed:false});
 await db.exec('savepoint immutable');await expect(db.exec('delete from driver_photo_private.photos')).rejects.toThrow('supplementary_photo_is_immutable');await db.exec('rollback to savepoint immutable');
});

it('denies read and registration when the active company differs from the payload company',async()=>{await db.query("select set_config('app.active_tenant',$1,false)",[otherT]);await expect(context()).rejects.toThrow('photo_access_denied');await expect(register()).rejects.toThrow('photo_access_denied');expect((await db.query('select count(*)::int n from driver_photo_private.photos')).rows[0]).toEqual({n:0});});

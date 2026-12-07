// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { localPortalFunction } from './helpers/portalPrivacyDatabase';
import type { PGlite } from '@electric-sql/pglite';
import { setupDriverGraph, id, nonce, nextNonce } from './helpers/driverAccessDatabaseFixture';
let db: PGlite;
const cnpj = '12345678000195', email = cnpj + '@cliente.agvlog.invalid';
const sql = readFileSync('supabase/migrations/20261130193154_portal_cnpj_first_access.sql','utf8');
beforeAll(async () => {
  db = await setupDriverGraph();
  await db.exec(`alter table clients add column tax_id text;
    alter table auth.users add column encrypted_password text default '';
    grant usage on schema private to authenticated;
    update clients set tax_id='12.345.678/0001-95' where id='${id.client}';`);
  await db.exec('create table fiscal_documents(id uuid primary key,tenant_id uuid,client_id uuid,remitter_cnpj text,recipient_cnpj text,deleted_at timestamptz)');
  for(const name of ['portal_user_can_access_fiscal_document','portal_user_can_view_financial','portal_user_can_download_fiscal_document']) await db.exec(localPortalFunction(name));
  await db.exec(localPortalFunction('_portal_assert_client_access'));
  // Projection-only reader fixture exercises the native predicate patch; the
  // complete production RPC projections are exercised on real GoTrue/CI below.
  await db.exec(`create function public.list_client_documents_v2(_tenant_id uuid,_client_id uuid)
    returns bigint language plpgsql security definer as $$begin
    perform public._portal_assert_client_access(_tenant_id, _client_id);
    return (select count(*) from fiscal_documents fd
    where fd.tenant_id = _tenant_id and public.portal_user_can_access_fiscal_document(_tenant_id, fd.id)
      and (_client_id IS NULL OR fd.client_id = _client_id));end;$$`);
  await db.exec(sql);
  await db.exec(`create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
   create table proof_of_delivery(id uuid primary key,tenant_id uuid,fiscal_document_id uuid);
   create table entity_audit_log(tenant_id uuid,entity_type text,entity_id uuid,action text,old_data jsonb,new_data jsonb,actor_user_id uuid,actor_role text,source text);`);
  const tenantSql=readFileSync('supabase/migrations/20260910140823_require_matching_active_tenant_claim.sql','utf8');
  await db.exec(tenantSql.slice(0,tenantSql.indexOf('$function$;',tenantSql.indexOf('as $function$')+14)+'$function$;'.length));
  await db.exec(readFileSync('supabase/migrations/20261207172739_portal_authenticated_pod_access_audit.sql','utf8'));
}, 30000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); });
afterEach(async () => { await db.exec('rollback'); });
async function call<T = unknown>(role: string, query: string, args: unknown[] = []) {
  await db.exec('savepoint action');
  try { await db.exec(`set local role ${role}`); const result = await db.query<T>(query,args); await db.exec('reset role;release savepoint action'); return result.rows; }
  catch (cause) { await db.exec('rollback to savepoint action;reset role'); throw cause; }
}
async function enable(actor = id.admin, tenant = id.tenant) {
  await db.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
  return call<{r:{status:string}}>('authenticated','select manage_portal_cnpj_enrollment_v1($1,$2,true) r',[tenant,id.client]);
}
const claim = (initial='1234', reservation=nonce) => call<{r:{ok:boolean;email?:string}}>('service_role','select claim_portal_cnpj_enrollment_v1($1,$2,$3) r',[cnpj,initial,reservation]);
const insert = (reservation=nonce, password='synthetic-hash') => call('supabase_auth_admin',`insert into auth.users(id,email,encrypted_password,raw_user_meta_data)
 values($1,$2,$3,jsonb_build_object('agvlog_invite_nonce',$4::text)) returning id`,[id.newUser,email,password,reservation]);
it('creates no Auth identity or data access before a new password is set',async()=>{
  expect((await enable())[0].r.status).toBe('pending');
  expect((await claim())[0].r).toMatchObject({ok:true,email});
  expect((await db.query('select id from auth.users where email=$1',[email])).rows).toEqual([]);
  expect((await db.query('select id from client_portal_access where user_id=$1',[id.newUser])).rows).toEqual([]);
  await expect(insert(nonce,'')).rejects.toThrow('portal_enrollment_required');
});

it('audits an enrolled remitter CNPJ with the same scope as metadata, and denies revocation or another tenant',async()=>{
 await enable();await claim();await insert();
 const doc='91000000-0000-4000-8000-000000000011',pod='92000000-0000-4000-8000-000000000011';
 await db.query('insert into fiscal_documents(id,tenant_id,client_id,remitter_cnpj) values($1,$2,$3,$4)',[doc,id.tenant,id.otherAdmin,cnpj]);
 await db.query('insert into proof_of_delivery values($1,$2,$3)',[pod,id.tenant,doc]);
 await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[id.newUser,JSON.stringify({sub:id.newUser,role:'authenticated',active_tenant_id:id.tenant})]);
 await call('authenticated','select log_client_pod_access_v1($1,$2,true,$3)',[id.tenant,pod,'portal_pod_preview']);
 const logged=(await db.query('select actor_user_id,source,new_data from entity_audit_log')).rows;
 expect(logged).toEqual([{actor_user_id:id.newUser,source:'portal_pod_preview',new_data:{fiscal_document_id:doc,success:true}}]);
 await call('authenticated','select log_client_pod_access_v1($1,$2,false,$3)',[id.tenant,pod,'portal_pod_download']);
 await expect(call('authenticated','select log_client_pod_access_v1($1,$2,true)',[id.otherTenant,pod])).rejects.toThrow('tenant_context_mismatch');
 await db.exec('update client_portal_access set can_download_documents=false');
 await expect(call('authenticated','select log_client_pod_access_v1($1,$2,true)',[id.tenant,pod])).rejects.toThrow('access_denied');
 expect((await db.query<{n:number}>('select count(*)::int n from entity_audit_log')).rows[0].n).toBe(2);
 await expect(call('anon','select log_client_pod_access_v1($1,$2,true)',[id.tenant,pod])).rejects.toThrow('permission denied');
});
it('creates read-only client access and consumes the initial credential atomically',async()=>{
  await enable();await claim();await insert();
  const row=(await db.query('select user_id,access_type,can_view_financial,can_request_pickup,can_open_occurrences,can_download_documents from client_portal_access where user_id=$1',[id.newUser])).rows[0];
  expect(row).toEqual({user_id:id.newUser,access_type:'full',can_view_financial:false,can_request_pickup:false,can_open_occurrences:false,can_download_documents:true});
  expect((await db.query('select claim_nonce,user_id from private.portal_cnpj_enrollments')).rows).toEqual([{claim_nonce:null,user_id:id.newUser}]);
  expect((await claim())[0].r.ok).toBe(false);
  expect((await enable())[0].r.status).toBe('activated');
  expect((await db.query('select id from tenant_memberships where user_id=$1',[id.newUser])).rows).toEqual([]);
});
it('denies unknown clients and incorrect initial credentials, with persistent five-attempt throttling',async()=>{
  expect((await claim())[0].r.ok).toBe(false);await enable();
  for(let attempt=0;attempt<5;attempt++) expect((await claim('9999'))[0].r.ok).toBe(false);
  expect((await claim())[0].r.ok).toBe(false);
  expect((await db.query('select attempts from private.portal_cnpj_enrollments')).rows).toEqual([{attempts:5}]);
  await db.exec("update private.portal_cnpj_enrollments set attempt_window=clock_timestamp()-interval '16 minutes'");
  expect((await claim())[0].r.ok).toBe(true);
});
it('rejects overlapping and stale claims and preserves the winning nonce during cleanup',async()=>{
  await enable();await claim();expect((await claim('1234',nextNonce))[0].r.ok).toBe(false);
  await db.exec("update private.portal_cnpj_enrollments set claim_until=clock_timestamp()-interval '1 second'");
  expect((await claim('1234',nextNonce))[0].r.ok).toBe(true);
  await call('service_role','select release_portal_cnpj_enrollment_v1($1,$2)',[cnpj,nonce]);
  await expect(insert()).rejects.toThrow('portal_enrollment_required');await insert(nextNonce);
});
it('rolls Auth and enrollment back if the existing access trigger cannot attach the client',async()=>{
  await enable();await claim();await db.exec('alter table auth.users disable trigger attach_invited_user_access_after_auth_user_created');
  await expect(insert()).rejects.toThrow('portal_enrollment_access_missing');
  expect((await db.query('select id from auth.users where id=$1',[id.newUser])).rows).toEqual([]);
  expect((await db.query('select user_id from private.portal_cnpj_enrollments')).rows).toEqual([{user_id:null}]);
});
it('denies operators, another tenant admin and missing identities',async()=>{
  await expect(enable(id.operator)).rejects.toThrow('portal_admin_required');
  await expect(enable(id.otherAdmin)).rejects.toThrow('portal_admin_required');
  await db.exec("select set_config('request.jwt.claim.sub','',true)");
  await expect(call('authenticated','select manage_portal_cnpj_enrollment_v1($1,$2,true)',[id.tenant,id.client])).rejects.toThrow('portal_admin_required');
});
it.each(['anon','authenticated'])('keeps bootstrap and private enrollment inaccessible to %s',async role=>{
  await expect(call(role,'select claim_portal_cnpj_enrollment_v1($1,$2,$3)',[cnpj,'1234',nonce])).rejects.toThrow('permission denied');
  await expect(call(role,'select * from private.portal_cnpj_enrollments')).rejects.toThrow('permission denied');
});
it('rechecks client activity, CNPJ and the authorizing admin before activating',async()=>{
  await enable();await db.exec("update clients set active=false");expect((await claim())[0].r.ok).toBe(false);
  await db.exec("update clients set active=true,tax_id='12345678000196'");expect((await claim())[0].r.ok).toBe(false);
  await db.exec("update clients set tax_id='12345678000195';update tenant_memberships set active=false");expect((await claim())[0].r.ok).toBe(false);
});
it('does not let another client record take an already enabled CNPJ',async()=>{
  await enable();const other='41000000-0000-4000-8000-000000000002';
  await db.query('insert into clients(id,tenant_id,active,tax_id) values($1,$2,true,$3)',[other,id.tenant,cnpj]);
  await expect(call('authenticated','select manage_portal_cnpj_enrollment_v1($1,$2,true)',[id.tenant,other])).rejects.toThrow('outro cadastro');
});
it.each(['client','admin'])('rejects a %s revocation between reservation and Auth creation',async target=>{
  await enable();await claim();
  await db.exec(target==='client'?'update clients set active=false':'update tenant_memberships set active=false');
  await expect(insert()).rejects.toThrow('portal_enrollment_required');
  expect((await db.query('select id from auth.users where id=$1',[id.newUser])).rows).toEqual([]);
});

it('consults notes of the same CNPJ as remitter without depending on the recipient client_id',async()=>{
  await enable();await claim();await insert();
  await db.query('update clients set tax_id=$1',['12.345.678/0001-95']);
  await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id.newUser]);
  const own='91000000-0000-4000-8000-000000000001',foreign='91000000-0000-4000-8000-000000000002';
  await db.query("insert into fiscal_documents(id,tenant_id,client_id,remitter_cnpj) values($1,$2,$3,$4),($5,$2,$3,'99999999000191')",[own,id.tenant,id.otherAdmin,cnpj,foreign]);
  expect((await db.query('select portal_user_can_access_fiscal_document($1,$2) ok',[id.tenant,own])).rows).toEqual([{ok:true}]);
  expect((await db.query('select portal_user_can_access_fiscal_document($1,$2) ok',[id.tenant,foreign])).rows).toEqual([{ok:false}]);
  expect((await db.query('select list_client_documents_v2($1,$2)::integer n',[id.tenant,id.client])).rows).toEqual([{n:1}]);
  await expect(call('postgres','select list_client_documents_v2($1,$2)',[id.tenant,id.otherAdmin])).rejects.toThrow('not_authorized_for_client');
});

it('never grants another selected client or financial values through the CNPJ extension',async()=>{
  await enable();await claim();await insert();
  await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id.newUser]);
  const doc='91000000-0000-4000-8000-000000000003';
  await db.query('insert into fiscal_documents(id,tenant_id,client_id,remitter_cnpj) values($1,$2,$3,$4)',[doc,id.tenant,id.otherAdmin,cnpj]);
  expect((await db.query('select private.portal_cnpj_document_scope($1,$2,$3) ok',[id.tenant,doc,id.otherAdmin])).rows).toEqual([{ok:false}]);
  expect((await db.query('select portal_user_can_view_financial($1,$2) ok',[id.tenant,doc])).rows).toEqual([{ok:false}]);
  expect((await db.query('select portal_user_can_download_fiscal_document($1,$2) ok',[id.tenant,doc])).rows).toEqual([{ok:true}]);
  await db.exec('update client_portal_access set active=false');
  expect((await db.query('select portal_user_can_access_fiscal_document($1,$2) ok',[id.tenant,doc])).rows).toEqual([{ok:false}]);
});
it('does not fall back to legacy recipient grants for deleted notes or a changed enrollment CNPJ',async()=>{
  await enable();await claim();await insert();
  await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id.newUser]);
  const doc='91000000-0000-4000-8000-000000000004';
  await db.query('insert into fiscal_documents(id,tenant_id,client_id,remitter_cnpj,deleted_at) values($1,$2,$3,$4,now())',[doc,id.tenant,id.client,cnpj]);
  expect((await db.query('select portal_user_can_access_fiscal_document($1,$2) ok',[id.tenant,doc])).rows).toEqual([{ok:false}]);
  await db.exec("update fiscal_documents set deleted_at=null;update clients set tax_id='99999999000191'");
  expect((await db.query('select portal_user_can_access_fiscal_document($1,$2) ok',[id.tenant,doc])).rows).toEqual([{ok:false}]);
});

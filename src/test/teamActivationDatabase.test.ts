// @vitest-environment node
import type {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {afterAll,afterEach,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {setupFullGraph,gotrueTransaction,beforeRepair,providers} from './helpers/driverAuthOrderFixture';
import {id,roleQuery} from './helpers/driverAccessDatabaseFixture';
const m=vi.hoisted(()=>({factory:vi.fn(),handler:null as null|((request:Request)=>Promise<Response>),actor:'' as string|null,
 users:[] as Array<Record<string,unknown>>,generate:vi.fn(),invite:vi.fn(),remove:vi.fn(),readFailure:false,readErrors:[] as string[]}));
vi.mock('@supabase/supabase-js',async original=>({...await original<typeof import('@supabase/supabase-js')>(),createClient:m.factory}));
let db:PGlite;
const publishedAuth=JSON.parse(readFileSync('docs/qa/team-access-auth-before-2026-12-24.json','utf8')) as Array<{definition:string}>;
const email='colaborador@example.test';
type Result={data:Record<string,unknown>[]|Record<string,unknown>|null;error:unknown};
function from(table:string){
 if(!['tenant_memberships','client_portal_access','drivers','workspace_memberships','tenants'].includes(table))throw Error('Unexpected table');
 let columns='*',single=false,limit='';const where:string[]=[],values:unknown[]=[];
 const run=async():Promise<Result>=>{
  if(m.readFailure&&table==='tenant_memberships'&&columns==='id')return {data:null,error:new Error('Read failed')};
  try{const result=await db.query<Record<string,unknown>>(`select ${columns} from public.${table}${where.length?' where '+where.join(' and '):''}${limit}`,values);
   return {data:single?result.rows[0]??null:result.rows,error:null};}catch(error){m.readErrors.push(String(error));return {data:null,error};}
 };
 const q:Record<string,unknown>={};
 q.select=(value:string)=>{if(!/^[a-z_, ]+$/.test(value))throw Error('Unexpected columns');columns=value;return q;};
 q.eq=(key:string,value:unknown)=>{values.push(value);where.push(`${key}=$${values.length}`);return q;};
 q.in=(key:string,items:unknown[])=>{const slots=items.map(value=>{values.push(value);return '$'+values.length;});where.push(`${key} in (${slots.join(',')})`);return q;};
 q.limit=(value:number)=>{limit=' limit '+value;return q;};q.maybeSingle=()=>{single=true;return run();};
 q.then=(...args:Parameters<Promise<Result>['then']>)=>run().then(...args);return q;
}
async function rpc(name:string,args:Record<string,unknown>){
 try{
  if(name==='prepare_auth_invite_v2')await roleQuery(db,'service_role',`select prepare_auth_invite_v2($1,$2,$3,$4,$5::app_role,$6,$7,$8::jsonb)`,
   [args._email,args._tenant_id,args._invited_by,args._nonce,args._role,args._client_id,args._access_type,JSON.stringify(args._permissions)]);
  else if(name==='cancel_auth_invite')await roleQuery(db,'service_role','select cancel_auth_invite($1,$2)',[args._email,args._nonce]);
  else throw Error('Unexpected RPC');return {data:null,error:null};
 }catch(error){return {data:null,error};}
}
beforeAll(async()=>{
 vi.stubGlobal('Deno',{env:{get:(key:string)=>({SUPABASE_URL:'https://project.test',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',AGVLOG_APP_ORIGIN:'https://agvlogistica.vercel.app'}[key])},serve:(handler:typeof m.handler)=>{m.handler=handler;}});
 await import('../../supabase/functions/create-team-member/index');
});
beforeEach(async()=>{
 vi.clearAllMocks();db=await setupFullGraph();await db.exec(beforeRepair);
 for(const fn of publishedAuth)await db.exec(fn.definition);
 m.actor=id.admin;m.users=[];m.readFailure=false;m.readErrors=[];
 const caller={auth:{getUser:async()=>({data:{user:m.actor?{id:m.actor}:null},error:null})}};
 const admin={from,rpc,auth:{admin:{listUsers:async()=>({data:{users:m.users},error:null}),generateLink:m.generate,inviteUserByEmail:m.invite,deleteUser:m.remove}}};
 m.factory.mockImplementation((_url:string,key:string)=>key==='anon'?caller:admin);
 const create=async(options:{email:string;options:{data:{agvlog_invite_nonce:string}}})=>{
  let user=m.users.find(user=>user.email===options.email);
  if(!user){await gotrueTransaction(db,{user:id.newUser,login:options.email,reservation:options.options.data.agvlog_invite_nonce,serverAppMeta:null});
   user={id:id.newUser,email:options.email,app_metadata:providers,email_confirmed_at:null,confirmed_at:null,last_sign_in_at:null};m.users.push(user);}
  return {data:{user,properties:{hashed_token:'a'.repeat(64)}},error:null};
 };
 m.generate.mockImplementation(create);
 m.invite.mockImplementation(async(email:string,options:{data:{agvlog_invite_nonce:string}})=>{const result=await create({email,options});return {data:{user:result.data.user},error:null};});
},30000);
afterEach(async()=>{await db?.close();});afterAll(()=>vi.unstubAllGlobals());
const request=(overrides:Record<string,unknown>={})=>m.handler!(new Request('https://project.test/functions/v1/create-team-member',{method:'POST',headers:{authorization:'Bearer synthetic'},body:JSON.stringify({tenant_id:id.tenant,email,full_name:'Colaborador QA',role:'operator',delivery:'activation_link',...overrides})}));
async function pending(tenant=id.tenant,actor=id.admin){
 const nonce='synthetic-pending-invite-nonce-00000000001';
 await rpc('prepare_auth_invite_v2',{_email:email,_tenant_id:tenant,_invited_by:actor,_nonce:nonce,_role:'operator',_client_id:null,_access_type:null,_permissions:{}});
 await gotrueTransaction(db,{user:id.newUser,login:email,reservation:nonce,serverAppMeta:null});
 m.users=[{id:id.newUser,email,app_metadata:providers,email_confirmed_at:null,confirmed_at:null,last_sign_in_at:null}];
}
it.each(['operator','admin'])('creates one individual %s through real invite triggers and returns a private link without email or passwords',async role=>{
 const response=await request({role});expect({status:response.status,readErrors:m.readErrors}).toEqual({status:200,readErrors:[]});const result=await response.json();
 expect(response.headers.get('cache-control')).toBe('no-store');const url=new URL(result.activation_url);
 expect(url.origin+url.pathname).toBe('https://agvlogistica.vercel.app/set-password');expect(url.search).toBe('');expect(new URLSearchParams(url.hash.slice(1)).get('type')).toBe('invite');
 expect(m.invite).not.toHaveBeenCalled();expect(m.remove).not.toHaveBeenCalled();
 expect((await db.query('select tenant_id,role from tenant_memberships where user_id=$1',[id.newUser])).rows).toEqual([{tenant_id:id.tenant,role}]);
 expect((await db.query('select count(*)::int n from drivers where user_id=$1',[id.newUser])).rows).toEqual([{n:0}]);
 expect((await db.query('select raw_user_meta_data from auth.users where id=$1',[id.newUser])).rows[0]).toEqual({raw_user_meta_data:expect.not.objectContaining({agvlog_invite_nonce:expect.anything()})});
});
it('reissues only an unactivated account in the same company without duplicating its identity or membership',async()=>{
 await pending();const response=await request();expect(response.status).toBe(200);expect((await response.json()).pending_existing).toBe(true);
 expect((await db.query('select count(*)::int n from auth.users where email=$1',[email])).rows).toEqual([{n:1}]);
 expect((await db.query('select count(*)::int n from tenant_memberships where user_id=$1',[id.newUser])).rows).toEqual([{n:1}]);
});
it.each([null,id.operator,id.otherAdmin])('denies an unauthenticated, operator or foreign administrator before creating a link (%s)',async actor=>{
 m.actor=actor;expect((await request()).status).toBe(actor?403:401);expect(m.generate).not.toHaveBeenCalled();
});
it('does not generate links for confirmed accounts',async()=>{
 await pending();m.users[0].email_confirmed_at='2026-12-20T12:00:00Z';expect((await request()).status).toBe(409);expect(m.generate).not.toHaveBeenCalled();
});
it('does not generate links for pending users belonging to another company',async()=>{
 await pending(id.otherTenant,id.otherAdmin);
 expect((await request()).status).toBe(409);expect(m.generate).not.toHaveBeenCalled();expect(m.remove).not.toHaveBeenCalled();
});
it('preserves ordinary email delivery and its atomic membership creation',async()=>{
 const response=await request({delivery:'email'});expect(response.status).toBe(200);const data=await response.json();
 expect(data.invited).toBe(true);expect(data.activation_url).toBeUndefined();expect(m.generate).not.toHaveBeenCalled();expect(m.invite).toHaveBeenCalledTimes(1);
 expect((await db.query('select role from tenant_memberships where user_id=$1',[id.newUser])).rows).toEqual([{role:'operator'}]);
});
it('does not accept trusted driver-provisioning flags from the team creation payload',async()=>{
 const response=await request({permissions:{driver_workspace_creation_v1:true,driver_creation_user_id:id.admin}});
 expect(response.status).toBe(200);
 expect((await db.query('select raw_app_meta_data from auth.users where id=$1',[id.newUser])).rows).toEqual([{raw_app_meta_data:providers}]);
 expect((await db.query('select count(*)::int n from drivers where user_id=$1',[id.newUser])).rows).toEqual([{n:0}]);
});
it('does not delete an account when checking its already-created access fails',async()=>{
 m.readFailure=true;expect((await request()).status).toBe(500);expect(m.remove).not.toHaveBeenCalled();
 expect((await db.query('select count(*)::int n from auth.users where email=$1',[email])).rows).toEqual([{n:1}]);
});

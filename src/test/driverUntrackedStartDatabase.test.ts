// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const historical=readFileSync('supabase/migrations/20260910170901_harden_delivery_geofence_scope.sql','utf8').replace(/\r\n/g,'\n');
const original=historical.match(/create or replace function private\.bind_dispatch_trip_tracker\(\)[\s\S]*?\$function\$;/)![0];
const forward=readFileSync('supabase/migrations/20261207164447_allow_untracked_vehicle_delivery_start.sql','utf8');
const tenant='21000000-0000-4000-8000-000000000001',vehicle='25000000-0000-4000-8000-000000000001',link='24000000-0000-4000-8000-000000000001';
let db:PGlite;
beforeEach(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role;create schema private;
 create table public.tenant_feature_policy(tenant_id uuid,feature_key text,enabled boolean);
 create table public.vehicle_tracker_links(id uuid,tenant_id uuid,vehicle_id uuid,active boolean,start_at timestamptz,end_at timestamptz);
 create table public.binding_probe(tenant_id uuid,vehicle_id uuid,status text,actual_start_at timestamptz,tracker_link_id uuid);
 insert into public.tenant_feature_policy values('${tenant}','ssx_enabled',true);`);
 await db.exec(original);await db.exec(`revoke all on function private.bind_dispatch_trip_tracker() from public,anon,authenticated,service_role;
 create trigger binding before insert or update on public.binding_probe for each row execute function private.bind_dispatch_trip_tracker();`);
});
afterEach(async()=>{await db?.close();});
const start=async(tracker:string|null=null)=>db.query('insert into public.binding_probe values($1,$2,\'in_progress\',now(),$3) returning tracker_link_id',[tenant,vehicle,tracker]);
const addLink=async(active=true,extra='')=>db.exec(`insert into public.vehicle_tracker_links values('${link}','${tenant}','${vehicle}',${active},now()-interval '1 day',null);${extra}`);
describe('real tracker binding trigger on an isolated partial graph',()=>{
 it('reproduces the production blocker, then starts an unenrolled vehicle without inventing a tracker',async()=>{
  await expect(start()).rejects.toThrow('trip_tracker_binding_required');await db.exec(forward);
  expect((await start()).rows).toEqual([{tracker_link_id:null}]);
 });
 it('keeps the configured active tracker and refuses a mismatched one',async()=>{
  await addLink();await db.exec(forward);expect((await start()).rows).toEqual([{tracker_link_id:link}]);
  await expect(start('24000000-0000-4000-8000-000000000099')).rejects.toThrow('trip_tracker_binding_mismatch');
 });
 it('still blocks an expired or inactive configured tracker',async()=>{
  await addLink(false);await db.exec(forward);await expect(start()).rejects.toThrow('trip_tracker_binding_required');
  await db.exec("update public.vehicle_tracker_links set active=true,end_at=now()-interval '1 hour'");
  await expect(start()).rejects.toThrow('trip_tracker_binding_required');
 });
 it('rejects ambiguous enrollment even if SSX is disabled',async()=>{
  await addLink();await db.exec(forward);await db.exec(`insert into public.vehicle_tracker_links select '24000000-0000-4000-8000-000000000002',tenant_id,vehicle_id,active,start_at,end_at from public.vehicle_tracker_links;update public.tenant_feature_policy set enabled=false;`);
  await expect(start()).rejects.toThrow('trip_tracker_binding_ambiguous');
 });
 it('does not bind another tenant tracker or replace an existing trip binding with null',async()=>{
  await addLink();await db.exec(`update public.vehicle_tracker_links set tenant_id='21000000-0000-4000-8000-000000000002'`);await db.exec(forward);
  expect((await start()).rows).toEqual([{tracker_link_id:null}]);await expect(start(link)).rejects.toThrow('trip_tracker_binding_mismatch');
 });
 it('does not change private execute permissions and refuses an unknown function body',async()=>{
  await db.exec(forward);const acl=await db.query<{allowed:boolean}>("select has_function_privilege('authenticated','private.bind_dispatch_trip_tracker()','execute') allowed");expect(acl.rows[0].allowed).toBe(false);
  await expect(db.exec(forward)).rejects.toThrow('trip_tracker_binding_contract_changed');
 });
});

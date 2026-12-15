// @vitest-environment node
import {readFileSync} from 'node:fs';
import {beforeAll,beforeEach,afterEach,afterAll,expect,it} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {createTripLoadDatabase} from './helpers/tripLoadDatabase';
const source=JSON.parse(readFileSync('docs/qa/manual-load-completion-source-2026-12-15.json','utf8')) as {definition:string}[];
const migration=readFileSync('supabase/migrations/20261215135443_require_admin_load_completion_dates.sql','utf8');
const tenant='20000000-0000-4000-8000-000000000001',user='10000000-0000-4000-8000-000000000003',driver='60000000-0000-4000-8000-000000000001',trip='80000000-0000-4000-8000-000000000001',load='81000000-0000-4000-8000-000000000001';
let db:PGlite;
beforeAll(async()=>{db=await createTripLoadDatabase();await db.exec('alter table loads add column gate_departure_at timestamptz,add column arrival_at timestamptz');await db.exec(source[0].definition+';');await db.exec(migration);},30000);
beforeEach(async()=>{
 await db.exec('begin');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('test.operator','true',false)",[user]);
 await db.query('insert into drivers values($1,$2,$3,true)',[driver,tenant,user]);await db.query("insert into dispatch_trips(id,tenant_id,driver_id,status) values($1,$2,$3,'planned')",[trip,tenant,driver]);
 await db.query("insert into loads(id,tenant_id,status) values($1,$2,'ready')",[load,tenant]);await db.query('insert into dispatch_trip_loads(tenant_id,dispatch_trip_id,load_id) values($1,$2,$3)',[tenant,trip,load]);await db.query('select driver_start_trip($1)',[trip]);
});afterEach(async()=>{await db.exec('rollback');});afterAll(async()=>{await db?.close();});
async function transition(){await db.exec('savepoint manual_completion');try{const r=await db.query<{r:Record<string,unknown>}>("select transition_load_status_v1($1,$2,'delivered','Conferência administrativa') r",[tenant,load]);await db.exec('release savepoint manual_completion');return r.rows[0].r;}catch(e){await db.exec('rollback to savepoint manual_completion;release savepoint manual_completion');throw e;}}
it.each([[null,null],['2026-12-15T08:00:00Z',null],[null,'2026-12-15T10:00:00Z']])('rejects manual completion with missing dates %j %j and preserves status/history',async(departure,arrival)=>{
 await db.query('update loads set gate_departure_at=$1,arrival_at=$2 where id=$3',[departure,arrival,load]);const history=(await db.query('select count(*)::int n from load_status_history')).rows;
 await expect(transition()).rejects.toThrow('load_completion_requires_departure_and_arrival');expect((await db.query('select status from loads where id=$1',[load])).rows[0]).toEqual({status:'in_transit'});expect((await db.query('select count(*)::int n from load_status_history')).rows).toEqual(history);
});
it('rejects arrival before departure',async()=>{await db.query("update loads set gate_departure_at='2026-12-15T10:00Z',arrival_at='2026-12-15T08:00Z' where id=$1",[load]);await expect(transition()).rejects.toThrow('load_completion_invalid_date_order');});
it('accepts saved dates and keeps a repeated completion unchanged',async()=>{
 await db.query("update loads set gate_departure_at='2026-12-15T08:00Z',arrival_at='2026-12-15T10:00Z' where id=$1",[load]);expect(await transition()).toMatchObject({to_status:'delivered',changed:true});expect(await transition()).toMatchObject({to_status:'delivered',changed:false});
 expect((await db.query("select count(*)::int n from load_status_history where load_id=$1 and new_value='delivered'",[load])).rows[0]).toEqual({n:1});
});
it('does not require dates to start the assigned driver trip',async()=>{expect((await db.query('select status,gate_departure_at,arrival_at from loads where id=$1',[load])).rows[0]).toEqual({status:'in_transit',gate_departure_at:null,arrival_at:null});});
it('still denies an actor outside the operational scope',async()=>{await db.query("select set_config('test.operator','false',false)");await expect(transition()).rejects.toThrow('not_authorized');});

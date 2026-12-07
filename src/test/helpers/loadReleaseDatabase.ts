import {readFileSync} from 'node:fs';
import type {PGlite} from '@electric-sql/pglite';
import {createRedeliveryDatabase} from './redeliveryDatabase';
import {createLoadAggregateDatabase,loadAggregateSql} from './loadAggregateDatabase';
import {operationIds as i} from './operationOutcomeDatabase';
export async function createLoadReleaseDatabase():Promise<PGlite>{let db:PGlite;
 ({db}=await createRedeliveryDatabase());const reference=await createLoadAggregateDatabase();
 // Complete the captured planning schema with the actual aggregate-column types.
 for(const table of ['loads','drivers','vehicles','dispatch_trips']){
  const columns=(await reference.query<{name:string;type:string;def:string|null}>(`select a.attname name,format_type(a.atttypid,a.atttypmod) type,pg_get_expr(d.adbin,d.adrelid) def from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=$1::regclass and a.attnum>0 and not a.attisdropped`,['public.'+table])).rows;
  const have=new Set((await db.query<{name:string}>('select attname name from pg_attribute where attrelid=$1::regclass and attnum>0',['public.'+table])).rows.map(r=>r.name));
  for(const c of columns)if(!have.has(c.name))await db.exec(`alter table public.${table} add column "${c.name}" ${c.type}${c.def?' default '+c.def:''}`);
 }
 await reference.close();
 await db.exec("create schema if not exists extensions;create or replace function extensions.digest(bytea,text) returns bytea language sql immutable as $$select sha256($1)$$;");
 await db.exec('create table if not exists auth.users(id uuid primary key);insert into auth.users select distinct user_id from tenant_memberships where user_id is not null on conflict do nothing');
 for(const table of ['load_payments','driver_settlement_loads','closing_report_items','load_unloading_charges','payables','receivables'])await db.exec("create table if not exists public."+table+"(id uuid default gen_random_uuid(),load_id uuid references public.loads(id))");
 await db.exec(loadAggregateSql());
 await db.exec("create table if not exists public.trip_cargo_controls(dispatch_trip_id uuid,departed_at timestamptz)");
 await db.exec(readFileSync('supabase/migrations/20261127191506_archive_operational_load_preserving_history.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261207140000_release_undeparted_load_notes.sql','utf8'));
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);

return db;}

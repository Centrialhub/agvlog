// @vitest-environment node
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
vi.mock('@/integrations/supabase/client',()=>({supabase:{}}));
import {readFileSync} from 'node:fs';
import type {PGlite} from '@electric-sql/pglite';
import {createOperatorEventDatabase,podHistory} from './helpers/operatorEventDatabase';
import {operationIds as i} from './helpers/operationOutcomeDatabase';
import {parseOperatorPodHistory,parseOperatorPodCollections} from '@/lib/operationalEvents/operatorEventCommands';
const migration=readFileSync('supabase/migrations/20261205113719_restore_operator_pod_history.sql','utf8');
let db:PGlite;
beforeAll(async()=>{({db}=await createOperatorEventDatabase());},60000);
afterAll(async()=>db?.close());
it('reproduces the deployed obsolete reader and restores the strict frontend contract',async()=>{
 await db.exec('begin');
 try{
  await db.exec('drop function public.get_operator_pod_history_collections_v1(uuid,uuid,integer,integer,timestamptz,text)');
  const previous=JSON.parse(readFileSync('docs/qa/operator-pod-reader-before.json','utf8')) as Array<{signature:string;definition:string}>;
  await db.exec(previous.find(f=>f.signature==='get_operator_pod_history_collections_v1(uuid,uuid,integer,integer)')!.definition+';');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);
  const broken=await podHistory(db);
  expect(()=>parseOperatorPodHistory(broken,i.tenant,i.operator,i.doc)).toThrow('Histórico POD incompatível');
  await db.exec(migration);
  const fixed=parseOperatorPodHistory(await podHistory(db),i.tenant,i.operator,i.doc);
  expect(fixed.collection_revision).toHaveLength(64);
  const next=(await db.query<{result:unknown}>('select get_operator_pod_history_collections_v1($1,$2,2,25,$3,$4) result',[i.tenant,i.doc,fixed.snapshot_at,fixed.collection_revision])).rows[0].result;
  expect(parseOperatorPodCollections(next,i.tenant,i.doc,2).totals).toEqual(fixed.totals);
  expect(()=>parseOperatorPodHistory(fixed,i.otherTenant,i.operator,i.doc)).toThrow();
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.user]);
  await db.exec('savepoint denied');await expect(podHistory(db)).rejects.toMatchObject({code:'42501'});await db.exec('rollback to savepoint denied');
  expect((await db.query<{allowed:boolean}>("select has_function_privilege('anon','public.get_operator_pod_history_collections_v1(uuid,uuid,integer,integer,timestamptz,text)','execute') allowed")).rows[0].allowed).toBe(false);
 }finally{await db.exec('rollback');}
});

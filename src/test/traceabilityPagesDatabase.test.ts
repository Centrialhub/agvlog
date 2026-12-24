// @vitest-environment node
import {PGlite} from '@electric-sql/pglite';
import {expect,it} from 'vitest';
import {readTraceabilityPages} from '@/lib/traceabilityPages';

it('reads all 1,205 July notes in bounded SQL pages with tenant RLS, excluding August and another tenant',async()=>{
  const db=new PGlite(),tenant='10000000-0000-4000-8000-000000000001';
  try{
    await db.exec(`create table fiscal_documents(id uuid primary key,tenant_id uuid,issue_date date,created_at timestamptz);
      insert into fiscal_documents select md5(g::text)::uuid,'${tenant}','2026-07-15','2026-12-24'::timestamptz-g*interval '1 second' from generate_series(1,1205)g;
      insert into fiscal_documents select md5(('other'||g)::text)::uuid,'10000000-0000-4000-8000-000000000002','2026-07-15',now() from generate_series(1,20)g;
      insert into fiscal_documents values(gen_random_uuid(),'${tenant}','2026-08-01',now());
      create role authenticated;grant select on fiscal_documents to authenticated;alter table fiscal_documents enable row level security;
      create policy scoped on fiscal_documents for select to authenticated using(tenant_id=current_setting('app.tenant')::uuid);
      set role authenticated;set app.tenant='${tenant}';`);
    const ranges:number[][]=[];
    const rows=await readTraceabilityPages(async(from,to)=>{
      ranges.push([from,to]);
      const result=await db.query<{id:string}>(`select id from fiscal_documents where issue_date>=$1 and issue_date<=$2 order by created_at desc,id desc offset $3 limit $4`,['2026-07-01','2026-07-31',from,to-from+1]);
      return {data:result.rows,error:null};
    },new AbortController().signal);
    expect(rows).toHaveLength(1205);expect(new Set(rows.map(row=>row.id)).size).toBe(1205);
    expect(ranges).toEqual([[0,199],[200,399],[400,599],[600,799],[800,999],[1000,1199],[1200,1399]]);
  }finally{await db.close();}
});

it('rejects a partial report on errors, duplicates or cancellation',async()=>{
  const controller=new AbortController();let pages=0;
  await expect(readTraceabilityPages(async()=>{pages++;return pages===1?{data:[{id:'one'}],error:null}:{data:null,error:new Error('Falha na segunda página')};},controller.signal,undefined,1)).rejects.toThrow('Falha na segunda página');
  await expect(readTraceabilityPages(async()=>({data:[{id:'same'}],error:null}),controller.signal,undefined,1)).rejects.toThrow('Os dados mudaram');
  controller.abort();let called=false;
  await expect(readTraceabilityPages(async()=>{called=true;return {data:[],error:null};},controller.signal)).rejects.toThrow();expect(called).toBe(false);
});

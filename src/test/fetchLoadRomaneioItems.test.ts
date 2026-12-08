import {beforeEach,expect,it,vi} from 'vitest';
import {fetchLoadRomaneioItems} from '@/lib/loads/fetchLoadRomaneioItems';
const mock=vi.hoisted(()=>({fail:false,signals:[] as AbortSignal[],rows:[] as Array<{id:string;tenant_id:string;load_id:string}>,filters:[] as Array<{tenant:string;loads:readonly string[]}>}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
 const filters={tenant:'',loads:[] as readonly string[]};return {
 select(){return this;},eq(_field:string,value:string){filters.tenant=value;return this;},in(_field:string,value:readonly string[]){filters.loads=value;return this;},order(){return this;},
 range(from:number,to:number){mock.filters.push(filters);const result=Promise.resolve(mock.fail&&from>0?{data:null,error:new Error('Falha na segunda página')}:{data:(table==='fiscal_documents'?[{id:'invoice',tenant_id:'tenant',load_id:'invoice',invoice_number:'123'}]:mock.rows).filter(row=>row.tenant_id===filters.tenant&&filters.loads.includes(row.load_id)).slice(from,to+1),error:null});return Object.assign(result,{abortSignal:(signal:AbortSignal)=>{mock.signals.push(signal);return result;}});}
 };}}}));
beforeEach(()=>{mock.fail=false;mock.filters=[];mock.signals=[];mock.rows=Array.from({length:1201},(_,index)=>({id:'product-'+index,tenant_id:'tenant',load_id:'load'}));mock.rows.push({id:'foreign',tenant_id:'other',load_id:'load'});});
it('reads every product page before printing and keeps tenant/load filters on each page',async()=>{
 const rows=await fetchLoadRomaneioItems('tenant',['load']);expect(rows).toHaveLength(1201);expect(new Set(rows.map(row=>row.id)).size).toBe(1201);
 expect(rows.some(row=>row.id==='foreign')).toBe(false);expect(mock.filters).toHaveLength(3);expect(mock.filters.every(filter=>filter.tenant==='tenant'&&filter.loads.length===1&&filter.loads[0]==='load')).toBe(true);
});
it('fails instead of producing a partial complete-looking report when a product page fails',async()=>{
 mock.fail=true;await expect(fetchLoadRomaneioItems('tenant',['load'])).rejects.toThrow('Falha na segunda página');
});

it('passes the same cancellation signal through every page',async()=>{
 const controller=new AbortController();const rows=await fetchLoadRomaneioItems('tenant',['load'],controller.signal);
 expect(rows).toHaveLength(1201);expect(mock.signals).toHaveLength(3);expect(mock.signals.every(signal=>signal===controller.signal)).toBe(true);
});

it('hydrates a repeated invoice once while preserving all product allocations',async()=>{
 mock.rows=Array.from({length:1000},(_,i)=>({id:'p'+i,tenant_id:'tenant',load_id:'load',fiscal_document_id:'invoice'}));
 const result=await fetchLoadRomaneioItems('tenant',['load']);
 expect(result).toHaveLength(1000);
 expect(result.every(item=>item.fiscal_documents?.invoice_number==='123')).toBe(true);
 expect(mock.filters.filter(filter=>filter.loads.includes('invoice'))).toHaveLength(1);
});

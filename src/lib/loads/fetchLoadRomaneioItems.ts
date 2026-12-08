import {supabase} from '@/integrations/supabase/client';
import {fetchAllPostgrestPages} from '@/lib/supabase/fetchAllPages';
import type {RomaneioLoadItem} from './loadRomaneioDocuments';

type Invoice=NonNullable<RomaneioLoadItem['fiscal_documents']>&{id:string};
export async function fetchLoadRomaneioItems(tenantId:string,loadIds:readonly string[],signal?:AbortSignal):Promise<RomaneioLoadItem[]>{
 const ids=[...new Set(loadIds)],items:RomaneioLoadItem[]=[];
 for(let offset=0;offset<ids.length;offset+=100){
  signal?.throwIfAborted();
  items.push(...await fetchAllPostgrestPages<RomaneioLoadItem>((from,to)=>{
   const query=supabase.from('load_items')
    .select('id,load_id,fiscal_document_id,weight_kg,pallet_count')
    .eq('tenant_id',tenantId).in('load_id',ids.slice(offset,offset+100))
    .order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to);
   return signal?query.abortSignal(signal):query;
  }));
 }
 // Read each invoice once instead of repeating its RLS lookup for every product.
 const documentIds=[...new Set(items.flatMap(item=>item.fiscal_document_id?[item.fiscal_document_id]:[]))];
 const invoices=new Map<string,Invoice>();
 for(let offset=0;offset<documentIds.length;offset+=100){
  signal?.throwIfAborted();
  const rows=await fetchAllPostgrestPages<Invoice>((from,to)=>{
   const query=supabase.from('fiscal_documents')
    .select('id,invoice_number,remitter,recipient,recipient_city,recipient_state,recipient_neighborhood,value,weight_kg,issue_date')
    .eq('tenant_id',tenantId).in('id',documentIds.slice(offset,offset+100)).order('id').range(from,to);
   return signal?query.abortSignal(signal):query;
  });
  rows.forEach(row=>invoices.set(row.id,row));
 }
 if(documentIds.some(id=>!invoices.has(id)))throw new Error('Uma nota da carga não está disponível para impressão. Atualize a carga e tente novamente.');
 return items.map(item=>({...item,fiscal_documents:item.fiscal_document_id?invoices.get(item.fiscal_document_id)??null:null}));
}

import {supabase} from '@/integrations/supabase/client';
import {fetchAllPostgrestPages} from '@/lib/supabase/fetchAllPages';
import {selectLoadItemFiscalDocument} from './loadItemRelations';
import type {RomaneioLoadItem} from './loadRomaneioDocuments';

export async function fetchLoadRomaneioItems(tenantId:string,loadIds:readonly string[],signal?:AbortSignal):Promise<RomaneioLoadItem[]>{
 const ids=[...new Set(loadIds)],items:RomaneioLoadItem[]=[];
 for(let offset=0;offset<ids.length;offset+=100){
  items.push(...await fetchAllPostgrestPages<RomaneioLoadItem>((from,to)=>{
   const query=supabase.from('load_items')
   .select(`id,load_id,fiscal_document_id,weight_kg,pallet_count,${selectLoadItemFiscalDocument('invoice_number, remitter, recipient, recipient_city, recipient_state, recipient_neighborhood, value, weight_kg, issue_date')}`)
   .eq('tenant_id',tenantId).in('load_id',ids.slice(offset,offset+100))
   .order('created_at',{ascending:true}).order('id',{ascending:true}).range(from,to);
   return signal?query.abortSignal(signal):query;
  }));
 }
 return items;
}

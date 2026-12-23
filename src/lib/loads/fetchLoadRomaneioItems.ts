import {supabase} from '@/integrations/supabase/client';
import type {RomaneioLoadItem} from './loadRomaneioDocuments';
import {z} from 'zod';
const row=z.object({id:z.string().guid(),load_id:z.string().guid(),fiscal_document_id:z.string().guid().nullable(),weight_kg:z.number().nullable(),pallet_count:z.number(),fiscal_documents:z.object({invoice_number:z.string().nullable(),client_id:z.string().guid().nullable().optional(),recipient_cnpj:z.string().nullable().optional(),volume_count:z.number().nonnegative().nullable().optional(),remitter:z.string().nullable(),recipient:z.string().nullable(),recipient_city:z.string().nullable(),recipient_state:z.string().nullable(),recipient_neighborhood:z.string().nullable(),value:z.number().nullable(),weight_kg:z.number().nullable(),issue_date:z.string().nullable()}).nullable()});
export async function fetchLoadRomaneioItems(tenantId:string,loadIds:readonly string[],signal?:AbortSignal):Promise<RomaneioLoadItem[]>{
 const ids=[...new Set(loadIds)],items:RomaneioLoadItem[]=[];
 const rpc=supabase.rpc as unknown as (name:string,args:Record<string,unknown>)=>{abortSignal:(signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>}&PromiseLike<{data:unknown;error:unknown}>;
 for(let offset=0;offset<ids.length;offset+=100){
  signal?.throwIfAborted();const batch=ids.slice(offset,offset+100);
  const query=rpc.call(supabase,'get_load_romaneio_items_v1',{_tenant_id:tenantId,_load_ids:batch});
  const {data,error}=await (signal?query.abortSignal(signal):query);if(error)throw error;
  const rows=z.array(row).parse(data);
  if(rows.some(item=>!batch.includes(item.load_id)))throw new Error('Romaneio incompatível com as cargas solicitadas.');
  items.push(...rows);
 }
 return items;
}

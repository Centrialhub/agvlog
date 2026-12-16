import {z} from 'zod';
import {supabase} from '@/integrations/supabase/client';

export const UNASSIGNED_INVOICE_PAGE_SIZE=20;
const rowSchema=z.object({id:z.string().guid(),tenant_id:z.string().guid(),document_type:z.literal('inbound'),load_id:z.null(),deleted_at:z.null(),
 invoice_number:z.string(),remitter:z.string().nullable(),remitter_cnpj:z.string().nullable(),recipient:z.string().nullable(),
 recipient_city:z.string().nullable(),recipient_state:z.string().nullable(),status:z.string()});
export type UnassignedInvoice=z.infer<typeof rowSchema>;
export async function searchUnassignedInvoices(tenant:string,number:string,page:number,signal?:AbortSignal){
 if(!/^\d{1,20}$/.test(number)||!Number.isSafeInteger(page)||page<1)throw new Error('Informe somente o número da NF e uma página válida.');
 const first=(page-1)*UNASSIGNED_INVOICE_PAGE_SIZE;
 const query=supabase.from('fiscal_documents')
  .select('id, tenant_id, document_type, load_id, deleted_at, invoice_number, remitter, remitter_cnpj, recipient, recipient_city, recipient_state, status',{count:'exact'})
  .eq('tenant_id',tenant).eq('document_type','inbound').eq('invoice_number',number).is('load_id',null).is('external_history_group_id',null).is('deleted_at',null)
  .order('id').range(first,first+UNASSIGNED_INVOICE_PAGE_SIZE-1);
 const {data,error,count}=await (signal?query.abortSignal(signal):query);if(error)throw error;
 const rows=z.array(rowSchema).parse(data);
 if(rows.some(row=>row.tenant_id!==tenant||row.invoice_number!==number))throw new Error('A busca retornou notas fora da empresa ou número solicitado. Atualize a pesquisa.');
 if(typeof count!=='number'||!Number.isSafeInteger(count)||count<rows.length)throw new Error('Não foi possível confirmar a quantidade de notas encontradas.');
 return {rows,count};
}

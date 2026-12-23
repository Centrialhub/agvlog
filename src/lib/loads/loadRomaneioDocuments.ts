import {romaneioCityName,type RomaneioDoc} from '@/lib/romaneioPrint';
import type {Tables} from '@/integrations/supabase/types';

type Invoice = Pick<Tables<'fiscal_documents'>,'invoice_number'|'remitter'|'recipient'|'recipient_city'|'recipient_state'|'recipient_neighborhood'|'value'|'weight_kg'|'issue_date'> & {volume_count?:number|null;client_id?:string|null;recipient_cnpj?:string|null};
export type RomaneioLoadItem = Pick<Tables<'load_items'>,'id'|'load_id'|'fiscal_document_id'|'weight_kg'|'pallet_count'> & {fiscal_documents?:Invoice|null};
export type LoadRomaneioDoc = RomaneioDoc & {id:string};

/** Invoice value and fiscal volumes count once; product allocations supply physical weight. */
export function buildLoadRomaneioDocuments(items:readonly RomaneioLoadItem[]):LoadRomaneioDoc[]{
 const invoices=new Map<string,{doc:LoadRomaneioDoc;allocatedWeight:number;hasWeight:boolean;invoiceWeight:number}>();
 for(const item of items){
  // Neither invoice number nor recipient uniquely identifies a fiscal document.
  const key=item.fiscal_document_id?`invoice:${item.load_id}:${item.fiscal_document_id}`:`item:${item.id}`;
  let entry=invoices.get(key);
  if(!entry){
   const invoice=item.fiscal_documents,raw=invoice?.issue_date?.substring(0,10),date=raw?new Date(raw+'T12:00:00'):null;
   entry={doc:{id:key,city:romaneioCityName(invoice?.recipient_city,invoice?.recipient_state,invoice?.recipient_neighborhood),state:invoice?.recipient_state||'',
    remetente:invoice?.remitter||'—',destinatario:invoice?.recipient||'—',bairro:invoice?.recipient_neighborhood||'—',recipientId:invoice?.client_id,recipientTaxId:invoice?.recipient_cnpj,
    nfNumber:invoice?.invoice_number||'—',emissao:date&&!Number.isNaN(date.getTime())?date.toLocaleDateString('pt-BR'):'',
    valor:Number(invoice?.value)||0,peso:0,volumes:typeof invoice?.volume_count==='number'&&Number.isFinite(invoice.volume_count)&&invoice.volume_count>=0?invoice.volume_count:null},allocatedWeight:0,hasWeight:false,invoiceWeight:Number(invoice?.weight_kg)||0};
   invoices.set(key,entry);
  }
  if(item.weight_kg!=null&&Number.isFinite(Number(item.weight_kg))){entry.allocatedWeight+=Number(item.weight_kg);entry.hasWeight=true;}
 }
 return [...invoices.values()].map(entry=>({...entry.doc,peso:entry.hasWeight?Math.round(entry.allocatedWeight*1e6)/1e6:entry.invoiceWeight}));
}

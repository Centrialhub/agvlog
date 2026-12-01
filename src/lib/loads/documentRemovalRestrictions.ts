import {isRecord} from './documentChanges';
const finalStatuses=new Set(['delivered','returned','refused','failed','cancelled','partial_delivery','not_delivered']);
export function documentRemovalRestrictions(value:unknown):{id:string;label:string;reason:string}[]{
 if(!isRecord(value)||!Array.isArray(value.documents))return [];
 return value.documents.flatMap(d=>{
  if(!isRecord(d)||typeof d.id!=='string')return [];
  const reasons:string[]=[];
  if(finalStatuses.has(String(d.status)))reasons.push('resultado final de entrega ou cancelamento');
  if((d.cte_emitted_at||d.cte_emitted_outbound_id)&&d.can_detach_preserving_fiscal!==true)reasons.push('CT-e emitido ou vinculado');
  if(d.nfse_emitted_at)reasons.push('NFS-e emitida');
  return reasons.length?[{id:d.id,label:typeof d.invoice_number==='string'?`NF ${d.invoice_number}`:d.id.slice(0,8),reason:reasons.join('; ')}]:[];
 });
}

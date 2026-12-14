import type {Json} from '@/integrations/supabase/types';
import {getDriverDeliveryFiscalSnapshot,readDriverDeliveryFiscalSnapshot,type DriverDeliveryFiscalSnapshot} from './driverDeliveryFiscalSnapshot';
import {isDocumentTerminal} from '@/lib/status/documentStatus';

const turns=new Map<string,Promise<unknown>>();
export async function invoiceBatchTurn<T>(scope:string,work:()=>Promise<T>):Promise<T>{
 const previous=turns.get(scope)??Promise.resolve();
 const current=previous.catch(()=>undefined).then(()=>typeof navigator!=='undefined'&&navigator.locks?.request
  ?navigator.locks.request(`agvlog:invoice-batch:${scope}`,{mode:'exclusive'},work):work());turns.set(scope,current);
 try{return await current;}finally{if(turns.get(scope)===current)turns.delete(scope);}
}
export function batchSequence(details:Record<string,Json>){
 const value=details.invoice_batch_sequence;
 return details.invoice_batch_version===1&&typeof details.invoice_batch_id==='string'&&typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
}
const graph=(snapshot:DriverDeliveryFiscalSnapshot)=>JSON.stringify(snapshot.documents.map(({kind,document_id,allocation_id,load_id,attempt_id})=>
 [kind,document_id,allocation_id,load_id,attempt_id]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
export function assertInvoiceBatchSnapshot(original:DriverDeliveryFiscalSnapshot,current:DriverDeliveryFiscalSnapshot,target:Json|undefined){
 const before=original.documents.find(doc=>doc.document_id===target);
 const after=current.documents.find(doc=>doc.document_id===target);
 if(original.tenant_id!==current.tenant_id||original.actor_id!==current.actor_id||original.trip_id!==current.trip_id||original.stop_id!==current.stop_id
  ||graph(original)!==graph(current)||!before||!after||isDocumentTerminal(before.status)||before.status!==after.status
  ||current.documents.some(doc=>{const old=original.documents.find(item=>item.document_id===doc.document_id&&item.allocation_id===doc.allocation_id);return old?.status!==doc.status&&doc.status!=='delivered';})){
  throw Object.assign(new Error('A composição ou a situação desta nota mudou. Os canhotos foram preservados para conferência.'),{code:'invoice_batch_context_changed'});
 }
}
export async function invoiceBatchSnapshot(details:Record<string,Json>,scope:{tenant:string;actor:string;trip:string;stop:string}){
 const original=readDriverDeliveryFiscalSnapshot(details.fiscal_snapshot,scope);
 const current=await getDriverDeliveryFiscalSnapshot(scope);
 assertInvoiceBatchSnapshot(original,current,details.target_document_id);
 return current;
}

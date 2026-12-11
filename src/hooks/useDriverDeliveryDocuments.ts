import {useEffect} from 'react';
import type {DriverDeliveryFiscalSnapshot} from '@/lib/driver/driverDeliveryFiscalSnapshot';
import {isDocumentTerminal} from '@/lib/status/documentStatus';
import type {StopProduct,DriverStopDocument} from '@/components/driver/deliveries/driverDeliveryEvents';

export function useDriverDeliveryDocuments(snapshot:DriverDeliveryFiscalSnapshot|undefined,products:StopProduct[],finalizer:boolean,
 documentId:string,setDocumentId:(value:string)=>void,headers:DriverStopDocument[]=[],includeFinalized=false){
 const documents=(snapshot?.documents??[]).filter(doc=>includeFinalized||!isDocumentTerminal(doc.status)).map(doc=>{
  const header=headers.find(link=>link.fiscal_documents?.id===doc.document_id)?.fiscal_documents;
  const number=products.find(item=>item.fiscalDocumentId===doc.document_id)?.invoiceNumber??header?.invoice_number??doc.document_id.slice(0,8);
  const supplier=[header?.remitter,header?.remitter_cnpj].filter(Boolean).join(' · ');
  return {id:doc.document_id,label:`NF ${number}${supplier?' — '+supplier:''}`};
 });
 const singleDocumentId=documents.length===1?documents[0].id:null;
 useEffect(()=>{if(finalizer&&singleDocumentId&&!documentId)setDocumentId(singleDocumentId);},[finalizer,singleDocumentId,documentId,setDocumentId]);
 return documents;
}

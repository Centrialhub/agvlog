import type {OperationalEvent} from '@/hooks/useOperationalEvents';
export interface PrintProduct {itemId:string;documentId:string|null;invoice:string;code:string;description:string;unit:string;quantity:number|null;problemQuantity:number}
export interface PrintInvoice {id:string;tenant_id:string;invoice_number:string|null;remitter:string|null;recipient:string|null;issue_date:string|null}
export function occurrencePrintProducts(event:Pick<OperationalEvent,'report_details'>):PrintProduct[]{
 const details=event.report_details;if(!details||typeof details!=='object'||Array.isArray(details)||!Array.isArray(details.returned_product_rows))return [];
 const quantities=details.returned_items;if(!quantities||typeof quantities!=='object'||Array.isArray(quantities))return [];
 const seen=new Set<string>();const rows:PrintProduct[]=[];
 for(const value of details.returned_product_rows){
  if(!value||typeof value!=='object'||Array.isArray(value))continue;
  const {item_id,quantity_returned,quantity_original}=value;
  if(typeof item_id!=='string'||seen.has(item_id)||typeof value.description!=='string'||typeof value.unit!=='string'
   ||typeof quantity_returned!=='number'||!Number.isFinite(quantity_returned)||quantity_returned<=0||quantities[item_id]!==quantity_returned)continue;
  seen.add(item_id);rows.push({itemId:item_id,documentId:typeof value.document_id==='string'?value.document_id:null,
   invoice:typeof value.invoice_number==='string'?value.invoice_number:'',code:typeof value.code==='string'?value.code:'',description:value.description,unit:value.unit,
   quantity:typeof quantity_original==='number'&&Number.isFinite(quantity_original)?quantity_original:null,problemQuantity:quantity_returned});
 }
 return rows;
}

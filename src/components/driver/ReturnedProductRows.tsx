import {isRecord} from '@/lib/loads/operationDocumentOutcome';

export function ReturnedProductRows({details}:{details:unknown}){
 if(!isRecord(details)||!Array.isArray(details.returned_product_rows)||!isRecord(details.returned_items))return null;
 const quantities=details.returned_items;
 const rows=details.returned_product_rows.filter(row=>isRecord(row)&&typeof row.item_id==='string'
  &&typeof row.description==='string'&&typeof row.unit==='string'
  &&typeof row.quantity_returned==='number'&&Number.isFinite(row.quantity_returned)&&row.quantity_returned>0
  &&quantities[row.item_id]===row.quantity_returned);
 if(!rows.length)return null;
 return <section aria-label="Produtos devolvidos" className="rounded-md border p-3 space-y-2">
  <h3 className="text-sm font-semibold">Produtos devolvidos</h3>
  <ul className="divide-y">{rows.map((row,index)=><li key={index} className="py-2 text-sm">
   <p className="font-medium">{String(row.description)}</p>
   <p className="text-xs text-muted-foreground">{typeof row.invoice_number==='string'?`NF ${row.invoice_number} · `:''}{String(row.quantity_returned)} {String(row.unit)} devolvido(s)</p>
  </li>)}</ul>
 </section>;
}

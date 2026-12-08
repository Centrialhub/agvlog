import type {LoadItem} from '@/hooks/useLoadItems';
/** A product search must select the complete fiscal document, including hidden products. */
export function filterWholeLoadInvoices<T extends Pick<LoadItem,'id'|'load_id'|'fiscal_document_id'>>(items:readonly T[],match:(item:T)=>boolean):T[]{
 const matched=items.filter(match),documents=new Set(matched.filter(i=>i.fiscal_document_id).map(i=>i.load_id+':'+i.fiscal_document_id));
 const ids=new Set(matched.map(i=>i.id));
 return items.filter(i=>i.fiscal_document_id?documents.has(i.load_id+':'+i.fiscal_document_id):ids.has(i.id));
}
export function summarizeMovementInvoice(items:readonly LoadItem[]):LoadItem[]{
 if(!items.length)return [];
 if(!items[0].fiscal_document_id)return [...items];
 return [{...items[0],
  pallet_count:items.reduce((n,i)=>n+(Number(i.pallet_count)||0),0),weight_kg:items.reduce((n,i)=>n+(Number(i.weight_kg)||0),0),
  volume_m3:items.reduce((n,i)=>n+(Number(i.volume_m3)||0),0)}];
}

/** Count fiscal documents by identity, never by product or invoice number. */
export function uniqueMovementInvoices<T extends Pick<LoadItem,'id'|'load_id'|'fiscal_document_id'>>(items:readonly T[]):T[]{
 const unique=new Map<string,T>();
 for(const item of items){const key=item.load_id+':'+(item.fiscal_document_id?'invoice:'+item.fiscal_document_id:'item:'+item.id);if(!unique.has(key))unique.set(key,item);}
 return [...unique.values()];
}

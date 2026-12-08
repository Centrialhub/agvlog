import {describe,expect,it} from 'vitest';
import type {LoadItem} from '@/hooks/useLoadItems';
import {filterWholeLoadInvoices,summarizeMovementInvoice,uniqueMovementInvoices} from '@/lib/loads/movementInvoices';
import {documentRemovalRestrictions} from '@/lib/loads/documentRemovalRestrictions';
const item=(id:string,doc:string|null,description=id,load='A'):LoadItem=>({id,tenant_id:'tenant',load_id:load,order_id:null,fiscal_document_id:doc,item_description:description,quantity:2,pallet_count:1,weight_kg:3,volume_m3:0.5,status:'pending',notes:null,created_at:'',updated_at:''});
describe('selecting complete invoices instead of duplicated product rows',()=>{
 it('keeps every product in a matching note even when the search matches one product only',()=>{
  const items=[item('1','NF-A','Sabonete'),item('2','NF-A','Desodorante'),item('3','NF-B','X')];
  expect(filterWholeLoadInvoices(items,i=>i.item_description==='Sabonete').map(i=>i.id)).toEqual(['1','2']);
 });
 it('does not combine separate documents or loads and keeps manual items independent',()=>{
  const items=[item('1','NF-A'),item('2','NF-A','X','B'),item('3','NF-B'),item('4',null),item('5',null)];
  expect(filterWholeLoadInvoices(items,i=>['1','4'].includes(i.id)).map(i=>i.id)).toEqual(['1','4']);
 });
 it('shows one fiscal row without losing physical totals or changing persisted products',()=>{
  const items=[item('1','NF-A'),item('2','NF-A')],before=JSON.stringify(items);
  const rows=summarizeMovementInvoice(items);expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({quantity:2,pallet_count:2,weight_kg:6,volume_m3:1});expect(JSON.stringify(items)).toBe(before);
 });
 it('does not collapse unlinked manual allocations',()=>{expect(summarizeMovementInvoice([item('1',null),item('2',null)])).toHaveLength(2);});
});
describe('explain an authoritative fiscal restriction before submitting removal',()=>{
 it('identifies the exact invoice and distinguishes fiscal linkage from a final result',()=>{
  expect(documentRemovalRestrictions({documents:[{id:'a',invoice_number:'462530',status:'confirmed',cte_emitted_outbound_id:'cte'},{id:'b',invoice_number:'9',status:'delivered'}]})).toEqual([
   {id:'b',label:'NF 9',reason:'resultado final de entrega ou cancelamento'}]);
 });
 it('allows the server-reviewed planned detach while retaining final-result protection',()=>{expect(documentRemovalRestrictions({documents:[{id:'a',status:'confirmed',cte_emitted_at:'date',can_detach_preserving_fiscal:true}]})).toEqual([]);expect(documentRemovalRestrictions({documents:[{id:'a',status:'delivered',cte_emitted_at:'date',can_detach_preserving_fiscal:true}]})).toHaveLength(1);});
 it('does not mistake imported or confirmed NF-es for issued CT-es',()=>{expect(documentRemovalRestrictions({documents:[{id:'a',status:'confirmed'},{id:'b',status:'imported',cte_emitted_at:null}]})).toEqual([]);});
});

it('counts notes once across product rows without combining identities or manual allocations',()=>{
 const items=[item('1','A'),item('2','A'),item('3','B'),item('4','A','X','B'),item('5',null),item('6',null)];
 expect(uniqueMovementInvoices(items).map(i=>i.id)).toEqual(['1','3','4','5','6']);
 expect(uniqueMovementInvoices(filterWholeLoadInvoices(items,i=>i.id==='2'))).toHaveLength(1);
});

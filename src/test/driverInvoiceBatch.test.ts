import {describe,it,expect,vi} from 'vitest';
import {assertInvoiceBatchSnapshot,invoiceBatchTurn} from '@/lib/driver/driverInvoiceBatch';
import type {DriverDeliveryFiscalSnapshot} from '@/lib/driver/driverDeliveryFiscalSnapshot';
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:vi.fn()}}));
const snapshot=():DriverDeliveryFiscalSnapshot=>({version:1,tenant_id:'tenant',actor_id:'actor',trip_id:'trip',stop_id:'stop',captured_at:'2026-12-14T12:00:00Z',revision:'a'.repeat(32),
 documents:['one','two'].map(id=>({kind:'nfe',document_id:id,allocation_id:`allocation-${id}`,load_id:'load',attempt_id:`attempt-${id}`,status:'in_transit'}))});
describe('individual invoice batch pre-dispatch snapshot',()=>{
 it('accepts the first invoice completing while preserving the next invoice allocation',()=>{
  const before=snapshot(),after=snapshot();after.documents[0].status='delivered';after.revision='b'.repeat(32);
  expect(()=>assertInvoiceBatchSnapshot(before,after,'two')).not.toThrow();
 });
 it.each(['tenant_id','actor_id','trip_id','stop_id'] as const)('rejects changed %s',field=>{
  const after=snapshot();after[field]='other';expect(()=>assertInvoiceBatchSnapshot(snapshot(),after,'two')).toThrow();
 });
 it.each(['allocation_id','load_id','attempt_id'] as const)('rejects changed %s even for a sibling invoice',field=>{
  const after=snapshot();after.documents[0][field]='other';expect(()=>assertInvoiceBatchSnapshot(snapshot(),after,'two')).toThrow();
 });
 it('rejects removed or added invoices and a completed target',()=>{
  const missing=snapshot();missing.documents.pop();expect(()=>assertInvoiceBatchSnapshot(snapshot(),missing,'one')).toThrow();
  const added=snapshot();added.documents.push({...added.documents[0],document_id:'three'});expect(()=>assertInvoiceBatchSnapshot(snapshot(),added,'one')).toThrow();
  const completed=snapshot();completed.documents[1].status='delivered';expect(()=>assertInvoiceBatchSnapshot(snapshot(),completed,'two')).toThrow();
 });
 it('does not accept a sibling refusal as an automatic batch progression',()=>{
  const after=snapshot();after.documents[0].status='refused';expect(()=>assertInvoiceBatchSnapshot(snapshot(),after,'two')).toThrow();
 });
 it('serializes concurrent workers for the same stop and releases a failed turn',async()=>{
  const order:string[]=[];let release!:()=>void;const waiting=new Promise<void>(resolve=>{release=resolve;});
  const first=invoiceBatchTurn('same',async()=>{order.push('one');await waiting;order.push('one-done');});
  const second=invoiceBatchTurn('same',async()=>{order.push('two');throw Error('offline');});
  const failure=expect(second).rejects.toThrow('offline');
  await Promise.resolve();await Promise.resolve();expect(order).toEqual(['one']);release();await first;await failure;
  await invoiceBatchTurn('same',async()=>{order.push('three');});expect(order).toEqual(['one','one-done','two','three']);
 });
});

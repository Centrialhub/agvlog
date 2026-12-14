import {describe,it,expect} from 'vitest';
import {act,renderHook} from '@testing-library/react';
import {withDriverDeliveryOccurrences} from '@/lib/driver/driverDeliveryOccurrences';
import {useDriverDeliveryStopsView} from '@/hooks/useDriverDeliveryStopsView';
import type {DriverStop} from '@/components/driver/deliveries/driverDeliveryEvents';
import type {DriverOperationalEventItem} from '@/lib/driver/driverOperationalEventHistory';

const scope={tenantId:'tenant',driverId:'driver',tripId:'trip'};
const stop=()=>({id:'stop',tenant_id:'tenant',dispatch_trip_id:'trip',status:'pending',destination:'Cliente QA',clients:null,
 notes:null,dispatch_stop_documents:['one','two'].map(id=>({fiscal_documents:{id,invoice_number:id,reference_number:null}}))} as DriverStop);
const event=(document='one',subtype='canhoto_pendente')=>({id:crypto.randomUUID(),tenant_id:'tenant',driver_id:'driver',dispatch_trip_id:'trip',dispatch_stop_id:'stop',
 event_type:'outros',severity:'medium',description:'Canhoto retido para conferência',report_details:{event_subtype:subtype,target_document_id:document},payload:null,created_at:'2026-12-14T19:00:00Z'} as DriverOperationalEventItem);

describe('recorded delivery occurrences',()=>{
 it('separates an accepted request for every invoice without marking the client delivered',()=>{
  const original=stop(),annotated=withDriverDeliveryOccurrences([original],[event('one'),event('two')],scope);
  expect(original.recordedOccurrence).toBeUndefined();expect(annotated[0].status).toBe('pending');
  const {result}=renderHook(()=>useDriverDeliveryStopsView(annotated,new Set()));
  expect(result.current.enRouteCount).toBe(0);expect(result.current.occurrenceCount).toBe(1);expect(result.current.confirmedCount).toBe(0);
  act(()=>result.current.setTab('ocorrencias'));expect(result.current.filteredStops[0].recordedOccurrence?.label).toBe('Canhoto pendente');
 });
 it('keeps the client in route when only one of its invoices has a recorded request',()=>{
  const annotated=withDriverDeliveryOccurrences([stop()],[event('one'),event('one')],scope);
  const {result}=renderHook(()=>useDriverDeliveryStopsView(annotated,new Set()));
  expect(result.current.enRouteCount).toBe(1);expect(result.current.occurrenceCount).toBe(0);
 });
 it.each(['tenant_id','driver_id','dispatch_trip_id','dispatch_stop_id'] as const)('ignores another %s',key=>{
  const foreign={...event(),[key]:'foreign'};
  expect(withDriverDeliveryOccurrences([stop()],[foreign],scope)[0].recordedOccurrence).toBeUndefined();
 });
 it('does not hide a generic avaria, an unlinked event or a local-only pending request',()=>{
  expect(withDriverDeliveryOccurrences([stop()],[event('one','avaria'),event('foreign')],scope)[0].recordedOccurrence).toBeUndefined();
  const {result}=renderHook(()=>useDriverDeliveryStopsView([stop()],new Set(['stop'])));
  expect(result.current.enRouteCount).toBe(1);expect(result.current.occurrenceCount).toBe(0);
 });
 it('keeps completed stops in concluded even when they have an older occurrence',()=>{
  const annotated=withDriverDeliveryOccurrences([{...stop(),status:'delivered'}],[event('one'),event('two')],scope);
  const {result}=renderHook(()=>useDriverDeliveryStopsView(annotated,new Set()));
  expect(result.current.completedStops).toHaveLength(1);expect(result.current.occurrenceCount).toBe(0);expect(result.current.confirmedCount).toBe(1);
 });
});

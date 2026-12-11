import {expect,it} from 'vitest';
import {occurrenceCategory,matchesOccurrenceCategory} from '@/lib/operationalEvents/occurrenceCategories';
import type {OperationalEvent} from '@/hooks/useOperationalEvents';

it.each([
  ['delivered','delivered'],['partial_delivery','returns'],['returned','returns'],['client_refused','returns'],
  ['damaged','damaged'],['avaria','damaged'],['missing_goods','shortages'],['wrong_quantity','shortages'],
  ['boleto_extension','billing'],['solicitar_desconto','billing'],['unknown_new_event','other'],
])('classifies persisted event %s as %s',(type,expected)=>{
  expect(occurrenceCategory({event_type:type,report_details:null} as OperationalEvent)).toBe(expected);
});
it('uses the immutable redelivery subtype while keeping custom events in other',()=>{
  const redelivery={event_type:'outros',report_details:{event_subtype:'solicitar_reentrega'}} as unknown as OperationalEvent;
  expect(matchesOccurrenceCategory(redelivery,'redelivery')).toBe(true);
  expect(matchesOccurrenceCategory(redelivery,'occurrences')).toBe(true);
  const custom={event_type:'outros',report_details:{event_subtype:'custom:id',label:'ENTREGUE'}} as unknown as OperationalEvent;
  expect(occurrenceCategory(custom)).toBe('other');
  expect(matchesOccurrenceCategory({event_type:'delivered',report_details:null} as unknown as OperationalEvent,'occurrences')).toBe(false);
});

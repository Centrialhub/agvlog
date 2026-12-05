import {localDateTimeInputValue,optionalLocalDateUtcRange} from '@/lib/utils/formatDate';
import {isRecord} from './operationDocumentOutcome';

/** Display recorded outcome dates only; photo capture/upload clocks are not delivery evidence. */
export function loadNoteOutcomeDate(outcome:unknown,metadata:unknown){
 const meta=isRecord(metadata)?metadata:{};
 const recorded=isRecord(outcome)?outcome:null;
 const timestamp=recorded?.occurred_at??meta.delivery_at??meta.delivered_at??meta.ne_at;
 const precision=recorded?recorded.delivery_date_precision:meta.delivery_date_precision;
 const day=recorded?recorded.delivery_date:meta.delivery_date;
 if(precision==='day'&&typeof day==='string'&&optionalLocalDateUtcRange(day))
  return {type:'date' as const,value:day,title:'Data da entrega informada, sem horário. Use Corrigir resultado para alterar.'};
 return {type:'datetime-local' as const,value:typeof timestamp==='string'?localDateTimeInputValue(timestamp):'',
  title:'Data e hora do resultado registrado. Use Registrar ou Corrigir resultado para alterar.'};
}

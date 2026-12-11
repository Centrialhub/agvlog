import type { OperationalEvent } from '@/hooks/useOperationalEvents';

export const OCCURRENCE_CATEGORIES = [
  {id:'occurrences',label:'Ocorrências'},
  {id:'redelivery',label:'Reentregas'},
  {id:'returns',label:'Devoluções e recusas'},
  {id:'damaged',label:'Avarias'},
  {id:'shortages',label:'Faltas e divergências'},
  {id:'billing',label:'Boletos e descontos'},
  {id:'other',label:'Outras'},
  {id:'delivered',label:'Entregues'},
  {id:'all',label:'Todas'},
] as const;
export type OccurrenceCategory = typeof OCCURRENCE_CATEGORIES[number]['id'];
type Event = Pick<OperationalEvent,'event_type'|'report_details'>;

export function occurrenceCategory(event:Event): Exclude<OccurrenceCategory,'all'|'occurrences'> {
  const details=event.report_details;
  const subtype=details&&typeof details==='object'&&!Array.isArray(details)&&typeof details.event_subtype==='string'?details.event_subtype:'';
  const codes=[String(event.event_type),subtype];
  const has=(values:string[])=>codes.some(code=>values.includes(code));
  if(has(['solicitar_reentrega','redelivery','redelivery_requested']))return 'redelivery';
  if(has(['delivered','entregue','delivery_completed']))return 'delivered';
  if(has(['partial_delivery','return','returned','refused','client_refused','devolucao_parcial','devolucao_total','cliente_recusou','cliente_estava_fora']))return 'returns';
  if(has(['damaged','avaria']))return 'damaged';
  if(has(['missing_goods','missing_goods_fractional','wrong_quantity','wrong_product']))return 'shortages';
  if(has(['boleto_extension','atualizar_boleto','solicitar_desconto']))return 'billing';
  return 'other';
}
export function matchesOccurrenceCategory(event:Event,category:OccurrenceCategory) {
  const actual=occurrenceCategory(event);
  return category==='all'||(category==='occurrences'?actual!=='delivered':actual===category);
}

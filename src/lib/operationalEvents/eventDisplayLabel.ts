import {EVENT_TYPE_LABELS,type OperationalEvent} from '@/hooks/useOperationalEvents';
export function eventDisplayLabel(event:Pick<OperationalEvent,'event_type'|'report_details'>):string{
 const details=event.report_details;
 if(details&&typeof details==='object'&&!Array.isArray(details)&&typeof details.label==='string'&&details.label.trim())return details.label;
 if(details&&typeof details==='object'&&!Array.isArray(details)&&typeof details.event_label==='string'&&details.event_label.trim())return details.event_label;
 return EVENT_TYPE_LABELS[event.event_type]||event.event_type;
}

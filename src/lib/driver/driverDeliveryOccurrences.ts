import type {DriverStop} from '@/components/driver/deliveries/driverDeliveryEvents';
import type {DriverOperationalEventItem} from './driverOperationalEventHistory';

const labels:Record<string,string>={canhoto_pendente:'Canhoto pendente',solicitar_reentrega:'Reentrega solicitada'};
/** A recorded request is visible separately; it never changes the delivery outcome. */
export function withDriverDeliveryOccurrences(stops:DriverStop[],events:DriverOperationalEventItem[],
 scope:{tenantId:string;driverId:string;tripId:string}):DriverStop[]{
 return stops.map(stop=>{
  if(stop.tenant_id!==scope.tenantId||stop.dispatch_trip_id!==scope.tripId)return stop;
  const byDocument=new Map<string,string>();
  for(const event of events){
   if(event.tenant_id!==scope.tenantId||event.driver_id!==scope.driverId||event.dispatch_trip_id!==scope.tripId||event.dispatch_stop_id!==stop.id)continue;
   const details=event.report_details;
   if(!details||typeof details!=='object'||Array.isArray(details))continue;
   const subtype=typeof details.event_subtype==='string'?details.event_subtype:'';
   const documentId=typeof details.target_document_id==='string'?details.target_document_id:'';
   if(documentId&&labels[subtype]&&!byDocument.has(documentId))byDocument.set(documentId,labels[subtype]);
  }
  const documents=stop.dispatch_stop_documents.map(link=>link.fiscal_documents?.id).filter((id):id is string=>!!id);
  const covered=documents.filter(id=>byDocument.has(id));
  if(!covered.length)return stop;
  const unique=[...new Set(covered.map(id=>byDocument.get(id)!))];
  return {...stop,recordedOccurrence:{label:unique.length===1?unique[0]:'Ocorrências registradas',
   coversAllDocuments:documents.length===stop.dispatch_stop_documents.length&&documents.length>0&&covered.length===documents.length}};
 });
}

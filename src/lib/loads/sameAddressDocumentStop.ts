import {isRecord,type ReplanningTarget} from './replanning';

export interface SameAddressStop {id:string;tripId:string;order:number;target:Extract<ReplanningTarget,{mode:'new'}>}
export interface PendingDocumentAddress {id:string;order:number;destination:string}
// A missing point must remain available as an address to resolve explicitly.
// Never substitute city-centre coordinates or pretend the address is geocoded.
export function pendingDocumentAddresses(context:unknown,loadId:string):PendingDocumentAddress[]{
 if(!isRecord(context)||!isRecord(context.graph)||!Array.isArray(context.graph.loads)||!Array.isArray(context.graph.stops))return [];
 const load=context.graph.loads.find(row=>isRecord(row)&&row.id===loadId);
 if(!isRecord(load)||typeof load.trip_id!=='string')return [];
 const tripId=load.trip_id;
 return context.graph.stops.flatMap(row=>{
  if(!isRecord(row)||row.dispatch_trip_id!==tripId||row.status!=='pending'||row.actual_arrival_at||row.actual_departure_at
   ||typeof row.id!=='string'||typeof row.destination!=='string'||!row.destination.trim()||typeof row.stop_order!=='number')return [];
  const hasPoint=typeof row.latitude==='number'&&Number.isFinite(row.latitude)&&Math.abs(row.latitude)<=90
   &&typeof row.longitude==='number'&&Number.isFinite(row.longitude)&&Math.abs(row.longitude)<=180;
  return hasPoint?[]:[{id:row.id,order:row.stop_order,destination:row.destination}];
 });
}
// An explicit operator selection of an existing point creates a separate
// delivery. Arrival, proof and financial records are never copied.
export function sameAddressDocumentStops(context:unknown,loadId:string):SameAddressStop[]{
 if(!isRecord(context)||!isRecord(context.graph)||!Array.isArray(context.graph.loads)||!Array.isArray(context.graph.stops))return [];
 const load=context.graph.loads.find(row=>isRecord(row)&&row.id===loadId);
 if(!isRecord(load)||typeof load.trip_id!=='string')return [];
 const tripId=load.trip_id;
 return context.graph.stops.flatMap(row=>{
  if(!isRecord(row)||row.dispatch_trip_id!==tripId||row.status!=='pending'||row.actual_arrival_at||row.actual_departure_at
   ||typeof row.id!=='string'||typeof row.destination!=='string'||!row.destination.trim()||typeof row.stop_order!=='number'
   ||typeof row.latitude!=='number'||!Number.isFinite(row.latitude)||Math.abs(row.latitude)>90
   ||typeof row.longitude!=='number'||!Number.isFinite(row.longitude)||Math.abs(row.longitude)>180)return [];
  return [{id:row.id,tripId,order:row.stop_order,target:{mode:'new' as const,destination:row.destination,
   latitude:row.latitude,longitude:row.longitude,client_id:null,location_source:'map_selected' as const,
   location_address:row.destination,location_provider:null,location_accuracy_m:null,location_confidence:null,
   location_audit:{selection:'existing_stop_point',source_stop_id:row.id,source_location_source:typeof row.location_source==='string'?row.location_source:null},
   geofence_radius_m:typeof row.geofence_radius_m==='number'&&row.geofence_radius_m>=50&&row.geofence_radius_m<=5000?row.geofence_radius_m:500}}];
 });
}

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useTenant } from '@/hooks/useTenant';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllPostgrestPages } from '@/lib/supabase/fetchAllPages';
import { driverDeliveryOfflineStore } from '@/lib/driver/driverDeliveryOfflineStore';
import { driverOfflineOutbox, DRIVER_OFFLINE_OUTBOX_CHANGED } from '@/lib/driver/driverOfflineOutbox';
import { completedDriverLoadIds } from '@/lib/driver/completedLoadVisibility';
import type { DriverLoadHistoryItem } from '@/lib/driver/driverLoadHistory';

export function useDriverCompletedLoadVisibility(loads:DriverLoadHistoryItem[],driverId?:string) {
  const {user}=useAuth();const {currentTenant}=useTenant();
  const tenant=currentTenant?.id,actor=user?.id;
  const [revision,setRevision]=useState(0);
  useEffect(()=>{const changed=()=>setRevision(value=>value+1);
    window.addEventListener(DRIVER_OFFLINE_OUTBOX_CHANGED,changed);
    return()=>window.removeEventListener(DRIVER_OFFLINE_OUTBOX_CHANGED,changed);
  },[]);
  const candidates=loads.filter(load=>load.status==='delivered'&&load.dispatch_trip_loads.length>0
    &&load.dispatch_trip_loads.every(link=>link.dispatch_trips.status==='completed'));
  const tripIds=[...new Set(candidates.flatMap(load=>load.dispatch_trip_loads.map(link=>link.dispatch_trip_id)))].sort();
  const query=useQuery({
    queryKey:['driver_completed_load_visibility',tenant,actor,driverId,tripIds.join(','),revision],
    enabled:!!tenant&&!!actor&&!!driverId&&tripIds.length>0,
    retry:false,refetchInterval:15000,refetchOnWindowFocus:'always' as const,gcTime:30000,
    queryFn:async({signal})=>{
      if(!tenant||!actor)return {stops:[],open:[],pending:[]};
      const [stops,open,drafts,commands]=await Promise.all([
        fetchAllPostgrestPages<{dispatch_trip_id:string;status:string}>((from,to)=>supabase.from('dispatch_stops')
          .select('dispatch_trip_id,status').eq('tenant_id',tenant).in('dispatch_trip_id',tripIds)
          .order('id').range(from,to).abortSignal(signal)),
        fetchAllPostgrestPages<{dispatch_trip_id:string|null}>((from,to)=>supabase.from('operational_events')
          .select('dispatch_trip_id').eq('tenant_id',tenant).in('dispatch_trip_id',tripIds)
          .is('resolved_at',null).neq('event_type','delivered').order('id').range(from,to).abortSignal(signal)),
        driverDeliveryOfflineStore.list(tenant,actor),driverOfflineOutbox.list(tenant,actor),
      ]);
      // Unreadable local storage rejects the query: uncertainty keeps the load visible.
      return {stops,open:open.flatMap(row=>row.dispatch_trip_id?[row.dispatch_trip_id]:[]),
        pending:[...drafts.map(draft=>draft.tripId),...commands.flatMap(command=>{
          const payload=command.payload;
          const trip=payload&&typeof payload==='object'&&!Array.isArray(payload)
            ?payload.trip_id??payload.tripId??payload.dispatch_trip_id:null;
          return [command.aggregateId,...(typeof trip==='string'?[trip]:[])];
        })]};
    },
  });
  if(!query.data||query.isError||!query.isFetchedAfterMount)return new Set<string>();
  return completedDriverLoadIds(candidates,query.data.stops,new Set(query.data.open),new Set(query.data.pending));
}

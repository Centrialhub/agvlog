import {useEffect,useMemo} from 'react';
import {useDriverOperationalEventHistory} from './useDriverOperationalEventHistory';
import {withDriverDeliveryOccurrences} from '@/lib/driver/driverDeliveryOccurrences';
import type {DriverStop} from '@/components/driver/deliveries/driverDeliveryEvents';

export function useDriverDeliveryOccurrences(stops:DriverStop[],scope:{tenantId?:string;driverId?:string;tripId?:string;online:boolean}){
 const history=useDriverOperationalEventHistory({driverId:scope.driverId,tripId:scope.tripId,
  enabled:scope.online&&!!scope.tenantId&&!!scope.tripId});
 const {fetchNextPage,hasNextPage,isFetching,isError}=history;
 useEffect(()=>{if(scope.online&&scope.tripId&&hasNextPage&&!isFetching&&!isError)void fetchNextPage().catch(()=>undefined);},
  [scope.online,scope.tripId,fetchNextPage,hasNextPage,isFetching,isError]);
 return useMemo(()=>scope.tenantId&&scope.driverId&&scope.tripId?withDriverDeliveryOccurrences(stops,history.data?.items??[],
  {tenantId:scope.tenantId,driverId:scope.driverId,tripId:scope.tripId}):stops,
  [stops,history.data,scope.tenantId,scope.driverId,scope.tripId]);
}

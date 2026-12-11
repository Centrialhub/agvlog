import type { DriverLoadHistoryItem } from './driverLoadHistory';

export function completedDriverLoadIds(loads:DriverLoadHistoryItem[],stops:Array<{dispatch_trip_id:string;status:string}>,openTrips:Set<string>,pendingTrips:Set<string>) {
  const hidden=new Set<string>();
  for(const load of loads){
    const links=load.dispatch_trip_loads;
    if(load.status!=='delivered'||!links.length)continue;
    if(links.every(link=>{
      const id=link.dispatch_trip_id;
      const tripStops=stops.filter(stop=>stop.dispatch_trip_id===id);
      return link.dispatch_trips.status==='completed'&&!openTrips.has(id)&&!pendingTrips.has(id)
        &&tripStops.length>0&&tripStops.every(stop=>stop.status==='delivered');
    }))hidden.add(load.id);
  }
  return hidden;
}

import {expect,it} from 'vitest';
import {completedDriverLoadIds} from '@/lib/driver/completedLoadVisibility';
import type {DriverLoadHistoryItem} from '@/lib/driver/driverLoadHistory';
const load={id:'load',status:'delivered',dispatch_trip_loads:[{dispatch_trip_id:'trip',dispatch_trips:{status:'completed',actual_start_at:'2026-12-11T12:00:00Z'}}]} as DriverLoadHistoryItem;
const stops=[{dispatch_trip_id:'trip',status:'delivered'}];
it('hides a fully delivered completed load without changing its records',()=>{
  const before=JSON.stringify(load);
  expect(completedDriverLoadIds([load],stops,new Set(),new Set()).has('load')).toBe(true);
  expect(JSON.stringify(load)).toBe(before);
});
it.each(['pending','arrived','partial_delivery','returned','cancelled'])('keeps load visible with %s stop',status=>{
  expect(completedDriverLoadIds([load],[...stops,{dispatch_trip_id:'trip',status}],new Set(),new Set()).size).toBe(0);
});
it('keeps unresolved occurrences, unsynced files and missing completion evidence visible',()=>{
  expect(completedDriverLoadIds([load],stops,new Set(['trip']),new Set()).size).toBe(0);
  expect(completedDriverLoadIds([load],stops,new Set(),new Set(['trip'])).size).toBe(0);
  expect(completedDriverLoadIds([load],[],new Set(),new Set()).size).toBe(0);
  expect(completedDriverLoadIds([{...load,status:'in_transit'}],stops,new Set(),new Set()).size).toBe(0);
  expect(completedDriverLoadIds([{...load,dispatch_trip_loads:[{...load.dispatch_trip_loads[0],dispatch_trips:{status:'in_transit',actual_start_at:null}}]}],stops,new Set(),new Set()).size).toBe(0);
});

import {act,renderHook} from '@testing-library/react';
import {expect,it} from 'vitest';
import {mapDeliveryReads} from '@/lib/driver/mapDeliveryReads';
import {useDriverDeliveryStopsView} from '@/hooks/useDriverDeliveryStopsView';
import type {DriverStop} from '@/components/driver/deliveries/driverDeliveryEvents';

it('shares two background read slots across products and fiscal snapshots',async()=>{
 let active=0,maximum=0;const release:Array<()=>void>=[];
 const read=async(value:number)=>{active++;maximum=Math.max(maximum,active);await new Promise<void>(resolve=>release.push(resolve));active--;return value;};
 const first=mapDeliveryReads([1,2,3],read),second=mapDeliveryReads([4,5,6],read);
 for(let n=0;n<8;n++){await Promise.resolve();await Promise.resolve();release.splice(0).forEach(done=>done());}
 expect(await first).toEqual([1,2,3]);expect(await second).toEqual([4,5,6]);expect(maximum).toBe(2);
});
it('never starts queued reads after an actor context is cancelled',async()=>{
 const controller=new AbortController();controller.abort();let calls=0;
 await expect(mapDeliveryReads([1,2,3],async n=>{calls++;return n;},controller.signal)).rejects.toMatchObject({name:'AbortError'});expect(calls).toBe(0);
});
it('searches every invoice while confirmed progress stays independent of search and local pending writes',()=>{
 const stop=(id:string,status:string,invoices:string[])=>({id,status,clients:{company_name:'Cliente'},dispatch_stop_documents:invoices.map(invoice_number=>({fiscal_documents:{invoice_number,reference_number:null}}))}) as DriverStop;
 const stops=[stop('done','delivered',['111','222']),stop('pending','pending',['333']),stop('queued','pending',['444'])];
 const {result}=renderHook(()=>useDriverDeliveryStopsView(stops,new Set(['queued'])));
 expect(result.current.confirmedCount).toBe(1);act(()=>result.current.setSearch('222'));
 expect(result.current.completedStops.map(s=>s.id)).toEqual(['done']);expect(result.current.confirmedCount).toBe(1);
 act(()=>result.current.setSearch('444'));expect(result.current.completedStops).toEqual([]);expect(result.current.filteredStops.map(s=>s.id)).toEqual(['queued']);expect(result.current.enRouteCount).toBe(1);
 act(()=>result.current.setSearch('not-found'));expect(result.current.completedStops).toEqual([]);expect(result.current.confirmedCount).toBe(1);
});

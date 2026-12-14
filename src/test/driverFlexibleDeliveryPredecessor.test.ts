import {beforeEach,expect,it,vi} from 'vitest';
import {driverDeliveryOfflineStore,type DriverDeliveryOfflineDraft} from '@/lib/driver/driverDeliveryOfflineStore';
const mock=vi.hoisted(()=>({list:vi.fn()}));
vi.mock('@/lib/driver/driverOfflineOutbox',async original=>({...await original<typeof import('@/lib/driver/driverOfflineOutbox')>(),driverOfflineOutbox:{list:mock.list}}));
const draft={tenantId:'tenant',actorId:'actor',tripId:'trip',stopId:'this-stop',createdAt:'2026-12-03T12:00:00Z'} as DriverDeliveryOfflineDraft;
const prior={kind:'arrival',aggregateId:'trip',createdAt:'2026-12-03T11:59:00Z',state:'needs_attention',lastError:'Fora do raio permitido'};
beforeEach(()=>mock.list.mockReset());
it('keeps a rejected old arrival for review without blocking a new delivery',async()=>{
 mock.list.mockResolvedValue([prior]);expect(await driverDeliveryOfflineStore.hasPendingPredecessor!(draft)).toBe(false);
 expect(mock.list).toHaveBeenCalledWith('tenant','actor');expect(prior.state).toBe('needs_attention');
});
it.each(['queued','syncing'])('still orders a %s arrival before the delivery',async state=>{
 mock.list.mockResolvedValue([{...prior,state}]);expect(await driverDeliveryOfflineStore.hasPendingPredecessor!(draft)).toBe(true);
});
it('keeps journey ordering and does not mix other trips or future records',async()=>{
 mock.list.mockResolvedValue([{...prior,kind:'journey',state:'queued'}]);expect(await driverDeliveryOfflineStore.hasPendingPredecessor!(draft)).toBe(true);
 mock.list.mockResolvedValue([{...prior,state:'queued',aggregateId:'other-trip'},{...prior,state:'queued',createdAt:'2026-12-03T12:01:00Z'}]);expect(await driverDeliveryOfflineStore.hasPendingPredecessor!(draft)).toBe(false);
});
it.each(['arrival','departure','occurrence'])('does not let another stop\'s %s hold this delivery, but preserves its own predecessor',async kind=>{
 mock.list.mockResolvedValue([{...prior,kind,state:'queued',payload:{stop_id:'another-stop'}}]);
 expect(await driverDeliveryOfflineStore.hasPendingPredecessor!(draft)).toBe(false);
 mock.list.mockResolvedValue([{...prior,kind,state:'queued',payload:{stop_id:'this-stop'}}]);
 expect(await driverDeliveryOfflineStore.hasPendingPredecessor!(draft)).toBe(true);
});
it('does not block delivery on an independent expense, and keeps cargo/checklist/journey ordering',async()=>{
 mock.list.mockResolvedValue([{...prior,kind:'expense',state:'queued'}]);expect(await driverDeliveryOfflineStore.hasPendingPredecessor!(draft)).toBe(false);
 for(const kind of ['cargo','checklist','journey']){
  mock.list.mockResolvedValue([{...prior,kind,state:'queued'}]);expect(await driverDeliveryOfflineStore.hasPendingPredecessor!(draft)).toBe(true);
 }
});

import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cleanup,renderHook,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {ReactNode} from 'react';
import {useDriverCompletedLoadVisibility} from '@/hooks/useDriverCompletedLoadVisibility';
import type {DriverLoadHistoryItem} from '@/lib/driver/driverLoadHistory';
const state=vi.hoisted(()=>({drafts:[] as Array<{tripId:string}>,error:false,eq:vi.fn(),list:vi.fn(),reads:vi.fn()}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'actor'}})}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'tenant'}})}));
vi.mock('@/lib/driver/driverDeliveryOfflineStore',()=>({driverDeliveryOfflineStore:{list:(...args:unknown[])=>{state.list(...args);return Promise.resolve(state.drafts);}}}));
vi.mock('@/lib/driver/driverOfflineOutbox',()=>({DRIVER_OFFLINE_OUTBOX_CHANGED:'outbox-change',driverOfflineOutbox:{list:async()=>[]}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
  const query={select:()=>query,eq:(...args:unknown[])=>{state.eq(table,...args);return query;},in:()=>query,is:()=>query,neq:()=>query,
    order:()=>query,range:()=>query,abortSignal:()=>query,then:(resolve:(value:unknown)=>unknown)=>{
      state.reads(table);return Promise.resolve({data:table==='dispatch_stops'?[{dispatch_trip_id:'trip',status:'delivered'}]:[],error:state.error?new Error('unavailable'):null}).then(resolve);
    }};return query;
}}}));
afterEach(cleanup);
beforeEach(()=>{vi.clearAllMocks();state.drafts=[];state.error=false;});
const load={id:'load',status:'delivered',dispatch_trip_loads:[{dispatch_trip_id:'trip',dispatch_trips:{status:'completed',actual_start_at:null}}]} as DriverLoadHistoryItem;
function setup(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});return renderHook(()=>useDriverCompletedLoadVisibility([load],'driver'),{
  wrapper:({children}:{children:ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>,
});}
it('confirms server evidence and reads only the current tenant and local actor before hiding',async()=>{
  const {result}=setup();await waitFor(()=>expect(result.current.has('load')).toBe(true));
  expect(state.eq).toHaveBeenCalledWith('dispatch_stops','tenant_id','tenant');
  expect(state.eq).toHaveBeenCalledWith('operational_events','tenant_id','tenant');
  expect(state.list).toHaveBeenCalledWith('tenant','actor');
});
it('keeps an unsynchronized receipt visible even when server stops are delivered',async()=>{
  state.drafts=[{tripId:'trip'}];const {result}=setup();
  await waitFor(()=>expect(state.reads).toHaveBeenCalledTimes(2));
  await waitFor(()=>expect(state.list).toHaveBeenCalled());expect(result.current.size).toBe(0);
});
it('does not hide anything when server confirmation fails',async()=>{
  state.error=true;const {result}=setup();await waitFor(()=>expect(state.reads).toHaveBeenCalledTimes(2));
  expect(result.current.size).toBe(0);
});

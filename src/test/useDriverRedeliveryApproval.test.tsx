import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {act,cleanup,renderHook,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {ReactNode} from 'react';
import {useDriverRedeliveryApproval} from '@/hooks/useDriverRedeliveryApproval';
const ids={tenant:'f3000000-0000-4000-8000-000000000001',actor:'f3000000-0000-4000-8000-000000000002',event:'f3000000-0000-4000-8000-000000000003',doc:'f3000000-0000-4000-8000-000000000004',load:'f3000000-0000-4000-8000-000000000005'};
const state=vi.hoisted(()=>({calls:vi.fn(),fail:true}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'f3000000-0000-4000-8000-000000000002'}})}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'f3000000-0000-4000-8000-000000000001'},currentRole:'admin'})}));
vi.mock('@/lib/loads/compositionMutation',()=>({invalidateCompositionQueries:async()=>{}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rest:{},rpc:function(this:{rest:object},name:string,args:{_payload?:Record<string,unknown>}){if(!this?.rest)throw new TypeError("Cannot read properties of undefined (reading 'rest')");return {abortSignal:async()=>{
  if(name==='get_driver_redelivery_approval_context_v1')return {data:{tenant_id:'f3000000-0000-4000-8000-000000000001',actor_id:'f3000000-0000-4000-8000-000000000002',event_id:'f3000000-0000-4000-8000-000000000003',approved:false,
    document_id:'f3000000-0000-4000-8000-000000000004',invoice_number:'635002',load_id:'f3000000-0000-4000-8000-000000000005',trip_id:null,stop_id:null,mode:'whole_document',can_approve:true,blocking_reason:null,revision:'a'.repeat(64),items:[]},error:null};
  state.calls(args._payload);if(state.fail)throw new Error('Tempo esgotado sem confirmação');
  return {data:{...args._payload,actor_id:'f3000000-0000-4000-8000-000000000002',document_id:'f3000000-0000-4000-8000-000000000004',source_load_id:'f3000000-0000-4000-8000-000000000005',status:'approved',available_for_planning:true,load_id:null},error:null};
}};}}}));
beforeEach(()=>{localStorage.clear();vi.clearAllMocks();state.fail=true;vi.stubGlobal('navigator',{locks:{request:async(_key:string,work:()=>Promise<unknown>)=>work()}});});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('preserves the exact approval command after timeout and recovers the same UUID',async()=>{
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const {result}=renderHook(()=>useDriverRedeliveryApproval(ids.event),{wrapper:({children}:{children:ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});
  await waitFor(()=>expect(result.current.context.data).toBeDefined());
  const input={revision:'a'.repeat(64),reason:'Conferido pela administração QA',confirmed_not_delivered:true as const,items:[{source_item_id:ids.doc,item_description:'Produto QA',pallet_count:1,weight_kg:12,volume_m3:0.5}]};
  await act(async()=>{await expect(result.current.submit(input)).rejects.toThrow('Tempo esgotado');});
  const key=`agvlog:redelivery-approval:v1:${ids.tenant}:${ids.actor}:${ids.event}`;
  const saved=JSON.parse(localStorage.getItem(key)!);expect(saved.command).toMatchObject(input);
  state.fail=false;await act(async()=>{await result.current.submit();});
  expect(state.calls.mock.calls[1][0]).toEqual(state.calls.mock.calls[0][0]);
  expect(localStorage.getItem(key)).toBeNull();
});

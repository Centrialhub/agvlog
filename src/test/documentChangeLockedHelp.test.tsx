import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,expect,it,vi} from 'vitest';
import {DocumentChangeDialog} from '@/components/loads/DocumentChangeDialog';
import type {useLoadDocumentChanges} from '@/hooks/useLoadDocumentChanges';
const mock=vi.hoisted(()=>({rpc:vi.fn(),submit:vi.fn(),release:vi.fn()}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'tenant'}})}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'operator'}})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc}}));
vi.mock('@/components/maps/LocationPicker',()=>({LocationPicker:()=>null}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it('replaces load_locked with an actionable release request for exactly the selected note, without writing',async()=>{
 mock.rpc.mockReturnValue({abortSignal:async()=>({data:null,error:{code:'23514',message:'load_locked'}})});
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const api={pending:[],isPending:false,recoveryError:null,submit:mock.submit} as unknown as ReturnType<typeof useLoadDocumentChanges>;
 render(<QueryClientProvider client={client}><DocumentChangeDialog api={api} loadId="load" selection={{action:'detach',documentIds:['nf636356']}} onClose={()=>undefined} onConfirmed={()=>undefined} onFailure={()=>undefined} onRequestRedelivery={mock.release}/></QueryClientProvider>);
 const button=await screen.findByRole('button',{name:'Solicitar liberação para nova carga'});fireEvent.click(button);
 expect(mock.release).toHaveBeenCalledExactlyOnceWith('nf636356');expect(mock.submit).not.toHaveBeenCalled();expect(screen.queryByText('load_locked')).toBeNull();client.clear();
});

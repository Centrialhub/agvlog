import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {OperationRedeliveryRequest} from '@/components/loads/OperationRedeliveryRequest';
const state=vi.hoisted(()=>({role:'operator',fail:false,commands:[] as Array<Record<string,unknown>>}));
const tenant='20000000-0000-4000-8000-000000000001',actor='20000000-0000-4000-8000-000000000002',doc='20000000-0000-4000-8000-000000000003',load='20000000-0000-4000-8000-000000000004',event='20000000-0000-4000-8000-000000000005';
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:actor}})}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:tenant},currentRole:state.role})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rest:{},rpc:function(this:{rest:object},_name:string,{_payload}:{_payload:Record<string,unknown>}){if(!this?.rest)throw new TypeError("Cannot read properties of undefined (reading rest)");return {abortSignal:async()=>{state.commands.push(_payload);return state.fail?{data:null,error:new Error('Network fetch failed')}:{data:{tenant_id:_payload.tenant_id,document_id:_payload.document_id,load_id:_payload.load_id,request_id:_payload.request_id,actor_id:actor,event_id:event,status:'requested'},error:null};}};}}}));
// The server acknowledgement is intentionally strict: omit command-only fields.
function view(){return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><OperationRedeliveryRequest documentId={doc} loadId={load} revision={'a'.repeat(64)} onClose={vi.fn()}/></MemoryRouter></QueryClientProvider>);}
beforeEach(()=>{localStorage.clear();state.role='operator';state.fail=false;state.commands=[];Object.defineProperty(navigator,'locks',{configurable:true,value:{request:async(_key:string,work:()=>Promise<void>)=>work()}});});afterEach(cleanup);
it('requires a reason and registers the operation request without releasing the note',async()=>{
 view();const button=screen.getByRole('button',{name:'Registrar solicitação pela operação'});expect(button).toBeDisabled();
 fireEvent.change(screen.getByLabelText('Motivo da solicitação'),{target:{value:'Valor insuficiente para rota'}});fireEvent.click(button);
 await waitFor(()=>expect(state.commands).toHaveLength(1));expect(state.commands[0]).toMatchObject({tenant_id:tenant,document_id:doc,load_id:load,reason:'Valor insuficiente para rota'});
 await waitFor(()=>expect(screen.getByRole('link',{name:'Abrir solicitação e autorização'})).toHaveAttribute('href',`/events?event=${event}`));
 expect(localStorage.length).toBe(0);
});
it('keeps the same request after an uncertain network send, including after remount',async()=>{
 state.fail=true;const instance=view();fireEvent.change(screen.getByLabelText('Motivo da solicitação'),{target:{value:'Nova tentativa necessária'}});fireEvent.click(screen.getByRole('button',{name:'Registrar solicitação pela operação'}));
 await waitFor(()=>expect(screen.getByRole('button',{name:'Recuperar solicitação'})).toBeEnabled());const first=state.commands[0];instance.unmount();state.fail=false;view();
 fireEvent.click(screen.getByRole('button',{name:'Recuperar solicitação'}));await waitFor(()=>expect(state.commands).toHaveLength(2));expect(state.commands[1]).toEqual(first);
 await waitFor(()=>expect(localStorage.length).toBe(0));
});
it('does not let a driver create an operation request',()=>{state.role='driver';view();fireEvent.change(screen.getByLabelText('Motivo da solicitação'),{target:{value:'Tentativa indevida'}});expect(screen.getByRole('button',{name:'Registrar solicitação pela operação'})).toBeDisabled();});

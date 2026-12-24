import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {InviteDialog} from '@/pages/TeamManagement';
const m=vi.hoisted(()=>({invoke:vi.fn(),insert:vi.fn(),copy:vi.fn(),closed:vi.fn(),success:vi.fn(),error:vi.fn()}));
vi.mock('@/hooks/useSonnerToast',()=>({useSonnerToast:()=>({success:m.success,error:m.error,info:vi.fn()})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:m.invoke},from:()=>({insert:m.insert})}}));
let client:QueryClient;
beforeEach(()=>{vi.clearAllMocks();client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:m.copy.mockResolvedValue(undefined)}});
});afterEach(()=>{cleanup();client.clear();});
function show(){render(<MemoryRouter><QueryClientProvider client={client}><InviteDialog open onOpenChange={m.closed} tenantId="tenant" drivers={[]}/></QueryClientProvider></MemoryRouter>);}
function fill(){fireEvent.change(screen.getByLabelText('Nome completo'),{target:{value:'Colaborador QA'}});fireEvent.change(screen.getByLabelText('E-mail do colaborador'),{target:{value:'staff@example.test'}});}
it('creates individual access, keeps the personal link visible for copying and does not request any password from the admin',async()=>{
 const activation=window.location.origin+'/set-password#token_hash='+'a'.repeat(64)+'&type=invite';
 m.invoke.mockResolvedValue({data:{success:true,email:'staff@example.test',activation_url:activation},error:null});show();
 expect(screen.queryByLabelText(/senha/i)).not.toBeInTheDocument();fill();fireEvent.click(screen.getByRole('button',{name:'Criar acesso e gerar link'}));
 await screen.findByRole('status');expect(m.invoke).toHaveBeenCalledWith('create-team-member',{body:{tenant_id:'tenant',email:'staff@example.test',full_name:'Colaborador QA',role:'operator',delivery:'activation_link'}});
 expect(screen.getByLabelText('Link pessoal de ativação')).toHaveValue(activation);expect(m.closed).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Copiar link de acesso'}));await waitFor(()=>expect(m.copy).toHaveBeenCalledWith(activation));
 fireEvent.click(screen.getByRole('button',{name:'Concluir'}));expect(m.closed).toHaveBeenCalledWith(false);
});
it('keeps email invitations available and does not report success for missing activation responses',async()=>{
 m.invoke.mockResolvedValue({data:{success:true,email:'staff@example.test'},error:null});show();fill();
 fireEvent.click(screen.getByRole('button',{name:'Criar acesso e gerar link'}));await waitFor(()=>expect(m.error).toHaveBeenCalled());expect(m.closed).not.toHaveBeenCalled();
 fireEvent.change(screen.getByLabelText('Como entregar o acesso'),{target:{value:'email'}});fireEvent.click(screen.getByRole('button',{name:'Enviar convite'}));
 await waitFor(()=>expect(m.closed).toHaveBeenCalledWith(false));expect(m.invoke).toHaveBeenLastCalledWith('create-team-member',expect.objectContaining({body:expect.objectContaining({delivery:'email'})}));
});
it('finds an existing account by its email without asking employees to locate a UUID',async()=>{
 m.invoke.mockResolvedValue({data:{users:[{id:'staff',email:'staff@example.test',full_name:'Colaborador QA'}]},error:null});m.insert.mockResolvedValue({error:null});show();
 fireEvent.mouseDown(screen.getByRole('tab',{name:'Usuário existente'}),{button:0,ctrlKey:false});
 fireEvent.change(await screen.findByLabelText('E-mail do usuário existente'),{target:{value:'staff@example.test'}});
 fireEvent.click(screen.getByRole('button',{name:'Buscar usuário por e-mail'}));await screen.findByText('Colaborador QA');
 fireEvent.click(screen.getByRole('button',{name:'Vincular membro'}));await waitFor(()=>expect(m.insert).toHaveBeenCalledWith({tenant_id:'tenant',user_id:'staff',role:'operator',active:true}));
 expect(screen.queryByLabelText('ID do Usuário (UUID)')).not.toBeInTheDocument();
});

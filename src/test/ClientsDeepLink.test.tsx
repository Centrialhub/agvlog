import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,expect,it,vi} from 'vitest';
import Clients from '@/pages/Clients';
const m=vi.hoisted(()=>({linked:vi.fn()}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'tenant'}})}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:vi.fn()})}));
vi.mock('@/hooks/useClients',()=>({useClientsPage:()=>({data:{rows:[],totalCount:0}}),useClientCounts:()=>({data:null}),
  useCreateClient:()=>({}),useUpdateClient:()=>({}),useClient:m.linked}));
vi.mock('@/components/clients/ClientFormDialog',()=>({ClientFormDialog:({open,client,onOpenChange}:{open:boolean;client:{id:string}|null;onOpenChange:(v:boolean)=>void})=>open?<div role="dialog">Cadastro {client?.id}<button onClick={()=>onOpenChange(false)}>Fechar cadastro</button></div>:null}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it('opens the exact linked client outside the first catalog page and does not reopen after closing',async()=>{
 const id='10000000-0000-4000-8000-000000000001';
 m.linked.mockReturnValue({data:{id,tenant_id:'tenant'},isLoading:false,isError:false});
 render(<MemoryRouter initialEntries={['/clients?clientId='+id]}><Clients/></MemoryRouter>);
 expect(await screen.findByRole('dialog')).toHaveTextContent('Cadastro '+id);expect(m.linked).toHaveBeenCalledWith(id);
 fireEvent.click(screen.getByRole('button',{name:'Fechar cadastro'}));expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('reports unavailable client links without opening an unrelated record',async()=>{
 m.linked.mockReturnValue({data:null,isLoading:false,isError:false});
 render(<MemoryRouter initialEntries={['/clients?clientId=10000000-0000-4000-8000-000000000099']}><Clients/></MemoryRouter>);
 expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível abrir esse cadastro nesta empresa');expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

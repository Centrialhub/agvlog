import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {DriverEventCatalogSettings} from '@/components/settings/DriverEventCatalogSettings';
const mocks=vi.hoisted(()=>({admin:true,tenant:'one',save:vi.fn(),refetch:vi.fn()}));
vi.mock('@/hooks/useTenant',()=>({useIsAdmin:()=>mocks.admin,useTenant:()=>({currentTenant:{id:mocks.tenant}})}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'actor'}})}));
vi.mock('@/hooks/useDriverEventCatalog',()=>({useDriverEventCatalog:()=>({data:[{id:'event',label:'Aguardando descarga',enabled:true,revision:2}],isPending:false,isError:false,refetch:mocks.refetch,save:{mutate:mocks.save,isPending:false}})}));
beforeEach(()=>{mocks.admin=true;mocks.tenant='one';mocks.save.mockReset();});afterEach(cleanup);
it('creates a named event and deactivates an existing one with its revision',()=>{
 render(<DriverEventCatalogSettings/>);fireEvent.change(screen.getByLabelText('Nome do evento'),{target:{value:'Cliente sem energia'}});
 fireEvent.click(screen.getByRole('button',{name:'Adicionar evento'}));
 expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({label:'Cliente sem energia',enabled:true,revision:0,id:expect.any(String)}),expect.any(Object));
 fireEvent.click(screen.getByRole('button',{name:'Desativar'}));expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({id:'event',revision:2,enabled:false}));
});
it('does not carry an admin draft across companies',()=>{
 const view=render(<DriverEventCatalogSettings/>);fireEvent.change(screen.getByLabelText('Nome do evento'),{target:{value:'Evento empresa anterior'}});
 mocks.tenant='two';view.rerender(<DriverEventCatalogSettings/>);expect(screen.getByLabelText('Nome do evento')).toHaveValue('');
});
it('does not offer event management to non-admins',()=>{
 mocks.admin=false;render(<DriverEventCatalogSettings/>);expect(screen.queryByRole('button',{name:'Adicionar evento'})).not.toBeInTheDocument();
});

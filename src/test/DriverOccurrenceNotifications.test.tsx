import {cleanup,render,screen,fireEvent,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {DriverOccurrenceNotifications} from '@/components/operational-events/DriverOccurrenceNotifications';
const mock=vi.hoisted(()=>({tenant:'tenant',actor:'actor',role:'operator',fetched:true,error:null as Error|null,rows:[] as Array<{id:string;tenant_id:string;event_type:string;description:string;label:null;event_label:null;created_at:string;resolved_at:null}>,play:vi.fn()}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:mock.tenant},currentRole:mock.role,loading:false,switchingTenant:false})}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:mock.actor}})}));
vi.mock('@/hooks/useDriverOccurrenceAlerts',()=>({useDriverOccurrenceAlerts:()=>({data:mock.rows,error:mock.error,isFetchedAfterMount:mock.fetched,refetch:vi.fn()})}));
vi.mock('@/hooks/useChatNotificationSound',()=>({useChatNotificationSound:()=>({ready:true,muted:false,play:mock.play,enable:vi.fn(),mute:vi.fn()})}));
const row=(id:string,at='2026-12-10T12:00:00Z')=>({id,tenant_id:'tenant',event_type:'partial_delivery',description:'Produto A: 2 unidades devolvidas. Motivo: avaria.',label:null,event_label:null,created_at:at,resolved_at:null});
beforeEach(()=>{Object.assign(mock,{tenant:'tenant',actor:'actor',role:'operator',fetched:true,error:null,rows:[row('old')]});mock.play.mockReset();});afterEach(cleanup);
const app=()=><MemoryRouter><input aria-label="Trabalho em andamento"/><DriverOccurrenceNotifications/></MemoryRouter>;
it('notifies once for a new driver occurrence, links to the complete event and preserves typing focus',async()=>{
 const view=render(app());expect(mock.play).not.toHaveBeenCalled();const input=screen.getByLabelText('Trabalho em andamento');input.focus();
 mock.rows=[row('new','2026-12-11T12:00:00Z'),row('old')];view.rerender(app());
 expect(await screen.findByText('Ocorrências dos motoristas',{selector:'h2'})).toBeVisible();expect(mock.play).toHaveBeenCalledTimes(1);
 expect(screen.getAllByRole('link',{name:/Abrir relato completo/})[0]).toHaveAttribute('href','/events?event=new');
 await waitFor(()=>expect(input).toHaveFocus());
 mock.rows=[...mock.rows];view.rerender(app());expect(mock.play).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole('button',{name:'Fechar avisos de ocorrências'}));expect(screen.queryByRole('heading',{name:'Ocorrências dos motoristas'})).not.toBeInTheDocument();
});
it('hides cached content after a failed refresh and never exposes another tenant or client role',async()=>{
 const view=render(app());fireEvent.click(screen.getByRole('button',{name:/Ocorrências dos motoristas:/}));expect(await screen.findByText(/Produto A:/)).toBeVisible();
 mock.error=new Error('Offline');view.rerender(app());expect(screen.queryByText(/Produto A:/)).not.toBeInTheDocument();expect(screen.getByRole('alert')).toBeVisible();
 mock.error=null;mock.fetched=false;mock.tenant='other';view.rerender(app());expect(screen.queryByText(/Produto A:/)).not.toBeInTheDocument();
 mock.role='client';view.rerender(app());expect(screen.queryByRole('button',{name:/Ocorrências dos motoristas:/})).not.toBeInTheDocument();
});

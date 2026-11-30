import {act,fireEvent,render,screen} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
import {DriverChatNotifications} from '@/components/driver/DriverChatNotifications';
const mock=vi.hoisted(()=>({actor:'agent',tenant:'tenant',role:'operator',play:vi.fn(),enable:vi.fn(),data:{pages:[{threads:[] as Array<{id:string;driver_id:string;driver_name:string;message:string;created_at:string;sender_id:string}>}]},error:null as Error|null,fetched:true}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:mock.actor}})}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:mock.tenant},currentRole:mock.role,loading:false})}));
vi.mock('@/hooks/useAgentChatDirectory',()=>({useAgentChatInbox:()=>({data:mock.data,error:mock.error,isFetchedAfterMount:mock.fetched,refetch:vi.fn()})}));
vi.mock('@/hooks/useChatNotificationSound',()=>({useChatNotificationSound:()=>({ready:true,muted:false,play:mock.play,enable:mock.enable,mute:vi.fn()})}));
vi.mock('@/components/driver/DriverConversation',()=>({DriverConversation:({driverId,agentId}:{driverId:string;agentId:string})=><p>Conversa {driverId} com {agentId}</p>}));
const row=(id:string,sender='driver')=>({id,driver_id:'driver-id',driver_name:'Motorista QA',message:'Preciso falar com você',created_at:new Date(Date.now()+1000).toISOString(),sender_id:sender});
beforeEach(()=>{vi.clearAllMocks();Object.assign(mock,{actor:'agent',tenant:'tenant',role:'operator',data:{pages:[{threads:[]}]},error:null,fetched:true});});
it('opens a corner alert and plays once per incoming message despite repeated refreshes',()=>{
 const view=render(<DriverChatNotifications/>);mock.data={pages:[{threads:[row('one')]}]};view.rerender(<DriverChatNotifications/>);
 expect(screen.getByRole('complementary',{name:'Chamados dos motoristas'})).toBeVisible();expect(mock.play).toHaveBeenCalledTimes(1);
 mock.data={pages:[{threads:[row('one')]}]};view.rerender(<DriverChatNotifications/>);expect(mock.play).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole('button',{name:'Responder a Motorista QA'}));expect(screen.getByText('Conversa driver-id com agent')).toBeVisible();
 mock.data={pages:[{threads:[row('two','agent')]}]};view.rerender(<DriverChatNotifications/>);expect(mock.play).toHaveBeenCalledTimes(1);
 mock.data={pages:[{threads:[row('three')]}]};view.rerender(<DriverChatNotifications/>);expect(mock.play).toHaveBeenCalledTimes(2);
});
it('does not ring for historical messages and hides content on a failed refresh',()=>{
 mock.data={pages:[{threads:[{...row('old'),created_at:'2020-01-01T00:00:00Z'}]}]};const view=render(<DriverChatNotifications/>);expect(mock.play).not.toHaveBeenCalled();
 mock.data={pages:[{threads:[row('new')]}]};view.rerender(<DriverChatNotifications/>);expect(screen.getByText('Preciso falar com você')).toBeVisible();
 mock.error=new Error('Offline');view.rerender(<DriverChatNotifications/>);expect(screen.queryByText('Preciso falar com você')).not.toBeInTheDocument();
});
it('clears private popups across tenant, user, role and notification-scope changes',async()=>{
 const {resetNotificationScope}=await import('@/lib/notificationScope');
 const view=render(<DriverChatNotifications/>);mock.data={pages:[{threads:[row('one')]}]};view.rerender(<DriverChatNotifications/>);expect(screen.getByText('Motorista QA')).toBeVisible();
 mock.fetched=false;mock.tenant='other';view.rerender(<DriverChatNotifications/>);expect(screen.queryByText('Motorista QA')).not.toBeInTheDocument();
 mock.role='client';view.rerender(<DriverChatNotifications/>);expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
 mock.role='operator';view.rerender(<DriverChatNotifications/>);act(()=>resetNotificationScope());expect(screen.queryByText('Motorista QA')).not.toBeInTheDocument();
});
it('minimizes without losing the open conversation, closes and reopens only for a new message',()=>{
 const view=render(<DriverChatNotifications/>);mock.data={pages:[{threads:[row('one')]}]};view.rerender(<DriverChatNotifications/>);
 fireEvent.click(screen.getByRole('button',{name:'Responder a Motorista QA'}));
 fireEvent.click(screen.getByRole('button',{name:'Minimizar chat dos motoristas'}));expect(screen.queryByRole('complementary',{name:'Chamados dos motoristas'})).not.toBeInTheDocument();
 expect(screen.getByText('Conversa driver-id com agent')).not.toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Reabrir chat dos motoristas'}));expect(screen.getByText('Conversa driver-id com agent')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Fechar chat dos motoristas'}));expect(screen.queryByText('Conversa driver-id com agent')).not.toBeInTheDocument();
 mock.data={pages:[{threads:[row('one')]}]};view.rerender(<DriverChatNotifications/>);expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
 mock.data={pages:[{threads:[row('two')]}]};view.rerender(<DriverChatNotifications/>);expect(screen.getByRole('complementary',{name:'Chamados dos motoristas'})).toBeVisible();
});

import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {DriverIncomingChatNotifications} from '@/components/driver/DriverIncomingChatNotifications';
const state=vi.hoisted(()=>({tenant:'tenant',actor:'driver-user',play:vi.fn(),fetched:true,error:null as Error|null,
 contacts:[] as Array<{user_id:string;name:string;last_message_id:string;last_created_at:string;last_message:string;last_sender_id:string}>,
 messages:[] as Array<{id:string;message:string;sender_id:string;sender_name:string;created_at:string}>}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:state.actor}})}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:state.tenant},loading:false,switchingTenant:false})}));
vi.mock('@/hooks/useCurrentDriver',()=>({useCurrentDriver:()=>({data:{id:'driver-id'}})}));
vi.mock('@/hooks/useAgentChatDirectory',()=>({useAgentChatContacts:()=>({data:{contacts:state.contacts},error:state.error,isFetchedAfterMount:state.fetched,refetch:vi.fn()})}));
vi.mock('@/hooks/useDriverMessages',()=>({useDriverMessages:()=>({data:{pages:[{messages:state.messages}]},error:null,isFetchedAfterMount:state.fetched,refetch:vi.fn()})}));
vi.mock('@/hooks/useChatNotificationSound',()=>({useChatNotificationSound:()=>({ready:true,muted:false,play:state.play,enable:vi.fn(),mute:vi.fn()})}));
vi.mock('@/components/driver/DriverConversation',()=>({DriverConversation:({agentId}:{agentId?:string})=><p>Conversa {agentId||'geral'}</p>}));
const row=(id:string)=>({user_id:'agent-id',name:'Faturista QA',last_message_id:id,last_created_at:new Date().toISOString(),last_message:'Pode conferir a entrega?',last_sender_id:'agent-id'});
beforeEach(()=>{vi.clearAllMocks();localStorage.clear();Object.assign(state,{tenant:'tenant',actor:'driver-user',contacts:[],messages:[],fetched:true,error:null});});
afterEach(cleanup);
it('notifies on any driver screen, plays once and opens the correct agent conversation',()=>{
 const view=render(<DriverIncomingChatNotifications/>);state.contacts=[row('message-one')];view.rerender(<DriverIncomingChatNotifications/>);
 expect(screen.getByText('Pode conferir a entrega?')).toBeVisible();expect(state.play).toHaveBeenCalledTimes(1);
 state.contacts=[row('message-one')];view.rerender(<DriverIncomingChatNotifications/>);expect(state.play).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole('button',{name:'Responder a Faturista QA'}));expect(screen.getByText('Conversa agent-id')).toBeVisible();
});
it('preserves dismissal without persisting message text and suppresses own messages',()=>{
 state.contacts=[row('old')];const view=render(<DriverIncomingChatNotifications/>);
 fireEvent.click(screen.getByRole('button',{name:'Fechar mensagens da operação'}));expect(localStorage.getItem('agvlog:driver-chat-alerts:v1:tenant:driver-user:driver-id')).not.toContain('Pode conferir');
 view.unmount();render(<DriverIncomingChatNotifications/>);expect(screen.queryByText('Pode conferir a entrega?')).not.toBeInTheDocument();
});
it('clears stale private content on a failed contact refresh or tenant change',async()=>{
 state.contacts=[row('one')];const view=render(<DriverIncomingChatNotifications/>);expect(screen.getByText('Pode conferir a entrega?')).toBeVisible();
 state.error=new Error('Offline');view.rerender(<DriverIncomingChatNotifications/>);expect(screen.queryByText('Pode conferir a entrega?')).not.toBeInTheDocument();
 state.tenant='other';state.fetched=false;view.rerender(<DriverIncomingChatNotifications/>);expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
 const {resetNotificationScope}=await import('@/lib/notificationScope');act(()=>resetNotificationScope());expect(screen.queryByText('Faturista QA')).not.toBeInTheDocument();
});
it('also alerts messages sent through the general operation chat',()=>{
 const view=render(<DriverIncomingChatNotifications/>);state.messages=[{id:'general-one',sender_id:'operator',sender_name:'Operação QA',message:'Aviso geral',created_at:new Date().toISOString()}];view.rerender(<DriverIncomingChatNotifications/>);
 fireEvent.click(screen.getByRole('button',{name:'Responder a Operação QA'}));expect(screen.getByText('Conversa geral')).toBeVisible();
});

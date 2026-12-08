import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {DriverAgentChats} from '@/components/driver/DriverAgentChats';
vi.mock('@/hooks/useAgentChatDirectory',()=>({useAgentChatContacts:()=>({data:{contacts:[{user_id:'a',name:'Atendente A',role:'operator',active:true,last_message_id:'1',last_created_at:'2026-12-08T10:00:00Z'},{user_id:'b',name:'Atendente B',role:'admin',active:true,last_message_id:null,last_created_at:null}]},isPending:false,error:null})}));
vi.mock('@/hooks/usePendingAgentChats',()=>({usePendingAgentChats:()=>({threads:[],error:null})}));
vi.mock('@/components/driver/DriverGeneralChat',()=>({default:()=> <p>Histórico geral</p>}));
vi.mock('@/components/driver/DriverConversation',async()=>{const {useState}=await import('react');return {DriverConversation:({agentId}:{agentId:string})=>{const [text,setText]=useState('');return <textarea aria-label={'Mensagem '+agentId} value={text} onChange={event=>setText(event.target.value)}/>;}};});
afterEach(cleanup);
it('opens the recent conversation immediately and preserves separate drafts when switching attendants',()=>{
 render(<DriverAgentChats driverId="driver"/>);
 expect(screen.getByLabelText('Conversar com')).toHaveValue('a');
 fireEvent.change(screen.getByLabelText('Mensagem a'),{target:{value:'Rascunho A'}});
 fireEvent.change(screen.getByLabelText('Conversar com'),{target:{value:'b'}});
 expect(screen.getByLabelText('Mensagem b')).toHaveValue('');
 fireEvent.change(screen.getByLabelText('Mensagem b'),{target:{value:'Rascunho B'}});
 fireEvent.change(screen.getByLabelText('Conversar com'),{target:{value:'a'}});
 expect(screen.getByLabelText('Mensagem a')).toHaveValue('Rascunho A');
 expect(screen.getByRole('navigation',{name:'Conversas abertas'})).toBeInTheDocument();
});

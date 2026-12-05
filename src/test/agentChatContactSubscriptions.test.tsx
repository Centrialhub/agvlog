import {cleanup,render} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,expect,it,vi} from 'vitest';
import {useAgentChatContacts} from '@/hooks/useAgentChatDirectory';
const state=vi.hoisted(()=>({channels:new Map<string,object>(),remove:vi.fn()}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'actor'}})}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'tenant'}})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{
 rpc:()=>({abortSignal:()=>new Promise(()=>{})}),
 channel:(name:string)=>{if(state.channels.has(name))throw new Error('Duplicate subscription');
 const channel={on:()=>channel,subscribe:()=>channel};state.channels.set(name,channel);return channel;},
 removeChannel:state.remove,
}}));
afterEach(()=>{cleanup();state.channels.clear();vi.clearAllMocks();});
function Contacts(){useAgentChatContacts('driver');return null;}
it('keeps global alerts and the chat directory subscribed independently and cleans up both',()=>{
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const view=render(<QueryClientProvider client={client}><Contacts/><Contacts/></QueryClientProvider>);
 expect(state.channels.size).toBe(2);
 expect([...state.channels.keys()].every(name=>name.startsWith('agent-contacts:tenant:actor:driver:'))).toBe(true);
 view.unmount();expect(state.remove).toHaveBeenCalledTimes(2);client.clear();
});

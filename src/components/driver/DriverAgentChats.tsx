import {useEffect,useState} from 'react';
import {useAgentChatContacts} from '@/hooks/useAgentChatDirectory';
import {usePendingAgentChats} from '@/hooks/usePendingAgentChats';
import {Button} from '@/components/ui/button';
import {DriverConversation} from './DriverConversation';
import DriverGeneralChat from './DriverGeneralChat';
import {chatError} from '@/lib/driver/chatCommands';
const roles={owner:'Gestão',admin:'Administração',operator:'Operação',history:'Histórico'};
export function DriverAgentChats({driverId}:{driverId:string}){
 const contacts=useAgentChatContacts(driverId),pending=usePendingAgentChats();
 const [opened,setOpened]=useState<string[]>([]),[selected,setSelected]=useState('');
 const open=(id:string)=>{setOpened(current=>current.includes(id)?current:[...current,id]);setSelected(id);};
 const people=contacts.error?[]:contacts.data?.contacts??[];
 useEffect(()=>{
  if(selected||!contacts.data||contacts.error)return;
  const recent=[...contacts.data.contacts].sort((a,b)=>(b.last_created_at??'').localeCompare(a.last_created_at??''));
  const initial=recent.find(person=>person.last_message_id)?.user_id??recent.find(person=>person.active)?.user_id;
  if(initial){setSelected(initial);setOpened([initial]);}
 },[contacts.data,contacts.error,selected]);
 const person=people.find(item=>item.user_id===selected);
 const name=(id:string)=>people.find(item=>item.user_id===id)?.name??'Atendente indisponível';
 return <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-background shadow-sm">
  <header className="shrink-0 space-y-1 border-b bg-primary/5 p-3">
   <label htmlFor="driver-chat-agent" className="text-xs font-medium text-muted-foreground">Conversar com</label>
   <select id="driver-chat-agent" className="h-11 w-full rounded-lg border bg-background px-3 text-base font-semibold" value={selected} disabled={contacts.isPending||!!contacts.error} onChange={event=>open(event.target.value)}>
    <option value="" disabled>Selecione um atendente</option>
    {people.map(item=><option key={item.user_id} value={item.user_id}>{item.name} · {roles[item.role]}{item.active?'':' · indisponível'}</option>)}
    <option value="general">Operação geral / histórico</option>
   </select>
   <p className="text-xs text-muted-foreground">{selected==='general'?'Conversa visível à equipe autorizada':person?roles[person.role]+' · conversa direta':'Cada atendente tem sua própria conversa.'}</p>
   {contacts.isPending?<p role="status">Carregando atendentes…</p>:null}
   {contacts.error?<div role="alert"><p>{chatError(contacts.error)}</p><Button variant="outline" onClick={()=>void contacts.refetch()}>Atualizar atendentes</Button></div>:null}
   {!contacts.isPending&&!contacts.error&&people.length===0?<p>Nenhum atendente disponível nesta empresa.</p>:null}
  </header>
  {opened.length>1?<nav aria-label="Conversas abertas" className="flex shrink-0 gap-1 overflow-x-auto border-b p-1">{opened.map(id=><Button size="sm" key={id} variant={selected===id?'secondary':'ghost'} aria-pressed={selected===id} className="max-w-48 shrink-0 truncate" onClick={()=>setSelected(id)}>{id==='general'?'Operação geral':name(id)}</Button>)}</nav>:null}
  {pending.error?<p role="alert" className="p-2 text-sm">{pending.error}</p>:null}
  {pending.threads.filter(thread=>thread.driverId===driverId).map(thread=><Button key={thread.agentId} variant="outline" className="shrink-0" onClick={()=>open(thread.agentId)}>Envio pendente: {name(thread.agentId)}</Button>)}
  {!selected?<p className="p-4 text-sm text-muted-foreground">Escolha o atendente acima para escrever sua mensagem.</p>:null}
  {opened.map(id=><div key={id} hidden={selected!==id} className={selected===id?'flex min-h-0 flex-1 flex-col overflow-hidden':'hidden'}>
   {id==='general'?<DriverGeneralChat heading={false} compact active={selected===id}/>:<DriverConversation compact driverId={driverId} agentId={id} active={selected===id}/>}
  </div>)}
 </div>;
}

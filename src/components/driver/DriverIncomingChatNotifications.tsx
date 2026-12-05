import {useEffect,useRef,useState} from 'react';
import {MessageSquare,Volume2,VolumeX,X} from 'lucide-react';
import {useAuth} from '@/hooks/useAuth';
import {useTenant} from '@/hooks/useTenant';
import {useCurrentDriver} from '@/hooks/useCurrentDriver';
import {useAgentChatContacts} from '@/hooks/useAgentChatDirectory';
import {useDriverMessages} from '@/hooks/useDriverMessages';
import {useChatNotificationSound} from '@/hooks/useChatNotificationSound';
import {useNotificationScope} from '@/lib/notificationScope';
import {Button} from '@/components/ui/button';
import {DriverConversation} from './DriverConversation';

type Alert={id:string;thread:string;name:string;text:string;at:string};
type Watermarks=Record<string,{id:string;at:string}>;
export function DriverIncomingChatNotifications(){
 const {user}=useAuth(),{currentTenant,loading,switchingTenant}=useTenant(),driver=useCurrentDriver(),epoch=useNotificationScope();
 if(!user||!currentTenant||loading||switchingTenant||!driver.data)return null;
 return <Incoming key={`${currentTenant.id}:${user.id}:${driver.data.id}:${epoch}`} tenant={currentTenant.id} actor={user.id} driver={driver.data.id}/>;
}
function Incoming({tenant,actor,driver}:{tenant:string;actor:string;driver:string}){
 const contacts=useAgentChatContacts(driver),general=useDriverMessages(driver),sound=useChatNotificationSound();
 const [alerts,setAlerts]=useState<Alert[]>([]),[opened,setOpened]=useState<Alert|null>(null);
 const storageKey=`agvlog:driver-chat-alerts:v1:${tenant}:${actor}:${driver}`;
 const acknowledged=useRef<Watermarks>({}),seen=useRef(new Map<string,string>());
 useEffect(()=>{try{const value:unknown=JSON.parse(localStorage.getItem(storageKey)||'{}');acknowledged.current={};
  if(value&&typeof value==='object'&&!Array.isArray(value))for(const [key,mark] of Object.entries(value)){
   if(mark&&typeof mark==='object'&&typeof mark.id==='string'&&typeof mark.at==='string'&&Number.isFinite(Date.parse(mark.at)))acknowledged.current[key]={id:mark.id,at:mark.at};
  }
 }catch{acknowledged.current={};}},[storageKey]);
 useEffect(()=>{
  const contactsReady=!contacts.error&&contacts.isFetchedAfterMount,generalReady=!general.error&&general.isFetchedAfterMount;
  if(!contactsReady&&!generalReady)return;
  const latestGeneral=generalReady?general.data?.pages[0]?.messages[0]:undefined;
  const incoming:Alert[]=(contactsReady?contacts.data?.contacts??[]:[]).filter(c=>c.last_message_id&&c.last_created_at&&c.last_sender_id!==actor)
   .map(c=>({id:c.last_message_id!,thread:c.user_id,name:c.name,text:c.last_message||'Mensagem recebida',at:c.last_created_at!}));
  if(latestGeneral&&latestGeneral.sender_id!==actor)incoming.push({id:latestGeneral.id,thread:'general',name:latestGeneral.sender_name||'Operação',text:latestGeneral.message,at:latestGeneral.created_at});
  const answered=new Set((contactsReady?contacts.data?.contacts??[]:[]).filter(c=>c.last_sender_id===actor).map(c=>c.user_id));
  if(latestGeneral?.sender_id===actor)answered.add('general');
  if(answered.size)setAlerts(current=>current.some(row=>answered.has(row.thread))?current.filter(row=>!answered.has(row.thread)):current);
  const fresh=incoming.filter(row=>{const mark=acknowledged.current[row.thread];return seen.current.get(row.thread)!==row.id&&(!mark||row.id!==mark.id&&Date.parse(row.at)>Date.parse(mark.at));});
  for(const row of fresh)seen.current.set(row.thread,row.id);
  if(fresh.length){setAlerts(current=>{const map=new Map(current.map(row=>[row.thread,row]));for(const row of fresh)map.set(row.thread,row);return [...map.values()].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,10);});sound.play();}
 },[contacts.data,contacts.error,contacts.isFetchedAfterMount,general.data,general.error,general.isFetchedAfterMount,actor,sound.play]);
 const dismiss=(row:Alert)=>{acknowledged.current[row.thread]={id:row.id,at:row.at};try{localStorage.setItem(storageKey,JSON.stringify(acknowledged.current));}catch{/* In-memory dismissal remains available. */}setAlerts(current=>current.filter(item=>item.thread!==row.thread));};
 const available=(row:Alert)=>row.thread==='general'?!general.error&&general.isFetchedAfterMount:!contacts.error&&contacts.isFetchedAfterMount;
 const safeAlerts=alerts.filter(available),safeOpened=opened&&available(opened)?opened:null;
 if(!alerts.length&&!opened)return null;
 return <aside aria-label="Mensagens da operação" className="fixed bottom-24 right-3 z-[60] flex max-h-[70dvh] w-[min(25rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border bg-background shadow-2xl">
  <header className="flex items-center justify-between gap-2 border-b p-2"><h2 className="flex items-center gap-2 text-sm font-semibold"><MessageSquare className="h-4 w-4"/>Mensagem da operação</h2>
   <Button size="sm" variant="ghost" aria-label={sound.ready&&!sound.muted?'Silenciar som das mensagens':'Ativar som das mensagens'} onClick={()=>{if(sound.ready&&!sound.muted)sound.mute();else void sound.enable();}}>{sound.muted?<VolumeX className="h-4 w-4"/>:<Volume2 className="h-4 w-4"/>}<span className="ml-1 text-xs">{sound.ready&&!sound.muted?'Som ativo':'Ativar som'}</span></Button>
   <Button size="icon" variant="ghost" aria-label="Fechar mensagens da operação" onClick={()=>{alerts.forEach(dismiss);setOpened(null);}}><X className="h-4 w-4"/></Button></header>
  {contacts.error||general.error?<p role="alert" className="p-3 text-sm">Algumas mensagens não puderam ser atualizadas. <button className="underline" onClick={()=>{void contacts.refetch();void general.refetch();}}>Tentar novamente</button></p>:null}
   <div aria-live="polite" className="max-h-40 overflow-y-auto">{safeAlerts.map(row=><div key={row.thread} className="flex gap-2 border-b p-3"><button className="min-w-0 flex-1 text-left" aria-label={`Responder a ${row.name}`} onClick={()=>{setOpened(row);dismiss(row);}}><span className="block font-semibold">{row.name}</span><span className="block truncate text-sm">{row.text}</span><span className="text-xs text-primary">Responder</span></button><Button size="icon" variant="ghost" aria-label={`Dispensar mensagem de ${row.name}`} onClick={()=>dismiss(row)}><X className="h-4 w-4"/></Button></div>)}</div>
   {safeOpened?<div className="min-h-0 overflow-y-auto"><DriverConversation key={safeOpened.thread} driverId={driver} agentId={safeOpened.thread==='general'?undefined:safeOpened.thread}/></div>:null}
 </aside>;
}

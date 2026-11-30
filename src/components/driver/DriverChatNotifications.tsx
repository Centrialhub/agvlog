import {useEffect,useRef,useState} from 'react';
import {MessageSquare,Volume2,VolumeX,X,Minus} from 'lucide-react';
import {useAuth} from '@/hooks/useAuth';
import {useTenant} from '@/hooks/useTenant';
import {useAgentChatInbox} from '@/hooks/useAgentChatDirectory';
import {useChatNotificationSound} from '@/hooks/useChatNotificationSound';
import {useNotificationScope} from '@/lib/notificationScope';
import {DriverConversation} from './DriverConversation';
import {Button} from '@/components/ui/button';
import type {AgentChatThread} from '@/lib/driver/agentChatDirectory';

export function DriverChatNotifications(){
 const {user}=useAuth(),{currentTenant,currentRole,loading,switchingTenant}=useTenant(),epoch=useNotificationScope();
 if(!user||!currentTenant||loading||switchingTenant||!['owner','admin','operator'].includes(currentRole??''))return null;
 return <InboxNotifications key={`${currentTenant.id}:${user.id}:${currentRole}:${epoch}`} actor={user.id}/>;
}
function InboxNotifications({actor}:{actor:string}){
 const inbox=useAgentChatInbox(),sound=useChatNotificationSound();
 const [alerts,setAlerts]=useState<AgentChatThread[]>([]),[opened,setOpened]=useState<AgentChatThread|null>(null);
 const [minimized,setMinimized]=useState(false),[errorDismissed,setErrorDismissed]=useState(false);
 useEffect(()=>{if(!inbox.error)setErrorDismissed(false);},[inbox.error]);
 const seen=useRef(new Map<string,string>()),initialized=useRef(false),mountedAt=useRef(Date.now());
 useEffect(()=>{
  // Cache from another screen must be revalidated before displaying any content.
  if(inbox.error||!inbox.isFetchedAfterMount||!inbox.data)return;
  const rows=inbox.data.pages[0]?.threads??[];
  const incoming=rows.filter(row=>row.sender_id!==actor&&seen.current.get(row.driver_id)!==row.id
   &&(initialized.current||Date.parse(row.created_at)>=mountedAt.current));
  for(const row of rows)seen.current.set(row.driver_id,row.id);
  initialized.current=true;
  const answered=new Set(rows.filter(row=>row.sender_id===actor).map(row=>row.driver_id));
  if(answered.size)setAlerts(current=>current.some(row=>answered.has(row.driver_id))?current.filter(row=>!answered.has(row.driver_id)):current);
  if(!incoming.length)return;
  setMinimized(false);
  setAlerts(current=>{
   const updated=new Map(current.map(row=>[row.driver_id,row]));for(const row of incoming)updated.set(row.driver_id,row);
   return [...updated.values()].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,10);
  });sound.play();
 },[inbox.data,inbox.isFetchedAfterMount,inbox.error,actor,sound.play]);
 const dismiss=(id:string)=>setAlerts(current=>current.filter(row=>row.driver_id!==id));
 const safeAlerts=inbox.error?[]:alerts;
 const soundButton=<Button size="sm" variant="ghost" aria-label={sound.muted?'Ativar som do chat':sound.ready?'Silenciar som do chat':'Ativar som do chat'}
  onClick={()=>{if(sound.ready&&!sound.muted)sound.mute();else void sound.enable();}}>
  {sound.muted?<VolumeX className="h-4 w-4"/>:<Volume2 className="h-4 w-4"/>}
  <span className="ml-1">{sound.muted||!sound.ready?'Ativar som':'Som ativo'}</span>
 </Button>;
 if(inbox.error&&!opened&&!errorDismissed)return <div role="alert" className="fixed bottom-3 right-3 z-40 flex items-center gap-2 rounded-lg border bg-background p-3 text-sm shadow">Chat sem conexão. <button className="underline" onClick={()=>void inbox.refetch()}>Tentar novamente</button><Button size="icon" variant="ghost" aria-label="Fechar aviso do chat" onClick={()=>setErrorDismissed(true)}><X className="h-4 w-4"/></Button></div>;
 if(!safeAlerts.length&&!opened)return !sound.ready||sound.muted?<div className="fixed bottom-4 right-4 z-40 rounded-lg border bg-background shadow">{soundButton}</div>:null;
 return <>{minimized?<Button className="fixed bottom-3 right-3 z-[60] gap-2 shadow-lg" aria-label="Reabrir chat dos motoristas" aria-expanded={false} onClick={()=>setMinimized(false)}><MessageSquare className="h-4 w-4"/>Chat dos motoristas{safeAlerts.length?` (${safeAlerts.length})`:null}</Button>:null}<aside aria-label="Chamados dos motoristas" hidden={minimized} className={minimized?'hidden':"fixed bottom-3 right-3 z-[60] flex max-h-[85dvh] w-[min(25rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border bg-background shadow-2xl"}>
  <header className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
   <h2 className="flex items-center gap-2 text-sm font-semibold"><MessageSquare className="h-4 w-4"/>Chat dos motoristas</h2>{soundButton}
   <Button size="icon" variant="ghost" aria-label="Minimizar chat dos motoristas" onClick={()=>setMinimized(true)}><Minus className="h-4 w-4"/></Button>
   <Button size="icon" variant="ghost" aria-label="Fechar chat dos motoristas" onClick={()=>{setOpened(null);setAlerts([]);setMinimized(false);setErrorDismissed(true);}}><X className="h-4 w-4"/></Button>
  </header>
  {safeAlerts.length?<div aria-live="polite" aria-relevant="additions text" className="max-h-52 shrink-0 overflow-y-auto divide-y">
   {safeAlerts.map(row=><div key={row.driver_id} className="flex items-start gap-2 p-3">
    <button className="min-w-0 flex-1 text-left" aria-label={`Responder a ${row.driver_name}`} onClick={()=>{setOpened(row);dismiss(row.driver_id);}}>
     <span className="block text-sm font-semibold">{row.driver_name}</span><span className="block truncate text-sm">{row.message}</span><span className="text-xs text-primary">Responder</span>
    </button>
    <Button size="icon" variant="ghost" aria-label={`Dispensar aviso de ${row.driver_name}`} onClick={()=>dismiss(row.driver_id)}><X className="h-4 w-4"/></Button>
   </div>)}
  </div>:null}
  {opened&&!inbox.error?<div className="min-h-0 overflow-y-auto"><h3 className="px-3 pt-2 text-sm font-semibold">{opened.driver_name}</h3><DriverConversation key={opened.driver_id} driverId={opened.driver_id} agentId={actor} active={!minimized}/></div>:null}
  {inbox.error?<p role="alert" className="p-3 text-sm">Conexão do chat indisponível. <button className="underline" onClick={()=>void inbox.refetch()}>Tentar novamente</button></p>:null}
 </aside></>;
}

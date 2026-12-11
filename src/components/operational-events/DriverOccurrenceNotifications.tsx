import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {Bell,Volume2,VolumeX,X} from 'lucide-react';
import {useAuth} from '@/hooks/useAuth';
import {useTenant} from '@/hooks/useTenant';
import {useNotificationScope} from '@/lib/notificationScope';
import {useDriverOccurrenceAlerts} from '@/hooks/useDriverOccurrenceAlerts';
import {useChatNotificationSound} from '@/hooks/useChatNotificationSound';
import {EVENT_TYPE_LABELS} from '@/hooks/useOperationalEvents';
import {Button} from '@/components/ui/button';
import {Popover,PopoverContent,PopoverTrigger} from '@/components/ui/popover';
const otherLabels:Record<string,string>={returned:'Devolução',refused:'Recusa',outros:'Ocorrência'};

export function DriverOccurrenceNotifications(){
 const {user}=useAuth();const {currentTenant,currentRole,loading,switchingTenant}=useTenant();const epoch=useNotificationScope();
 if(!user||!currentTenant||loading||switchingTenant||!['owner','admin','operator'].includes(currentRole??''))return null;
 return <Alerts key={`${currentTenant.id}:${user.id}:${currentRole}:${epoch}`}/>;
}
function Alerts(){
 const query=useDriverOccurrenceAlerts();const sound=useChatNotificationSound();const [open,setOpen]=useState(false);
 const seen=useRef(new Set<string>()),initialized=useRef(false),watermark=useRef(-Infinity);
 const rows=!query.error&&query.isFetchedAfterMount?query.data??[]:[];
 useEffect(()=>{
  if(query.error||!query.isFetchedAfterMount||!query.data)return;
  const incoming=query.data.filter(row=>!seen.current.has(row.id)&&Date.parse(row.created_at)>=watermark.current);
  for(const row of query.data)seen.current.add(row.id);
  if(!initialized.current){watermark.current=Math.max(-Infinity,...query.data.map(row=>Date.parse(row.created_at)));initialized.current=true;return;}
  if(incoming.length){setOpen(true);sound.play();}
 },[query.data,query.error,query.isFetchedAfterMount,sound.play]);
 return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild>
  <Button variant="outline" size="sm" aria-label={query.error?'Ocorrências dos motoristas: consulta indisponível':`Ocorrências dos motoristas: ${rows.length} pendentes`} className="gap-1">
   <Bell className="h-4 w-4"/><span className="hidden sm:inline">Ocorrências</span>{query.error?'!':rows.length>0?<span aria-live="polite" className="rounded-full bg-destructive px-1.5 text-xs text-destructive-foreground">{rows.length===30?'30+':rows.length}</span>:null}
  </Button>
 </PopoverTrigger><PopoverContent align="end" onOpenAutoFocus={event=>event.preventDefault()} className="w-[min(25rem,calc(100vw-2rem))] space-y-3">
  <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Ocorrências dos motoristas</h2>
   <Button size="icon" variant="ghost" aria-label={sound.ready&&!sound.muted?'Silenciar ocorrências':'Ativar som das ocorrências'} onClick={()=>{if(sound.ready&&!sound.muted)sound.mute();else void sound.enable();}}>{sound.muted?<VolumeX className="h-4 w-4"/>:<Volume2 className="h-4 w-4"/>}</Button>
   <Button size="icon" variant="ghost" aria-label="Fechar avisos de ocorrências" onClick={()=>setOpen(false)}><X className="h-4 w-4"/></Button>
  </div>
  {query.error?<p role="alert" className="text-sm">Não foi possível atualizar as ocorrências. <button className="underline" onClick={()=>void query.refetch()}>Tentar novamente</button></p>
   :!query.isFetchedAfterMount?<p role="status">Atualizando ocorrências…</p>:<div className="max-h-80 space-y-2 overflow-y-auto">
    {!rows.length&&<p className="text-sm text-muted-foreground">Nenhuma ocorrência pendente nesta consulta.</p>}
    {rows.map(row=><Link key={row.id} className="block rounded-md border p-3 text-sm hover:bg-accent" to={`/events?event=${encodeURIComponent(row.id)}`} onClick={()=>setOpen(false)}>
     <strong>{row.label||row.event_label||EVENT_TYPE_LABELS[row.event_type as keyof typeof EVENT_TYPE_LABELS]||otherLabels[row.event_type]||row.event_type}</strong>
     <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-muted-foreground">{row.description}</p><span className="mt-1 block text-xs text-primary">Abrir relato completo</span>
    </Link>)}
   </div>}
  <p className="text-xs text-muted-foreground">Até 30 ocorrências abertas mais recentes. Fechar este aviso não resolve a ocorrência. O som depende da permissão do navegador.</p>
  <Link className="text-sm underline" to="/events" onClick={()=>setOpen(false)}>Ver todas as ocorrências</Link>
 </PopoverContent></Popover>;
}

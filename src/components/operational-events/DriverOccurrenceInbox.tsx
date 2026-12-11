import {Link} from 'react-router-dom';
import {useAuth} from '@/hooks/useAuth';
import {useTenant} from '@/hooks/useTenant';
import {useOperationalEventsFiltered} from '@/hooks/useOperationalEvents';
import {eventDisplayLabel} from '@/lib/operationalEvents/eventDisplayLabel';
import {Card,CardContent,CardHeader,CardTitle} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {OccurrenceClientText} from './OperationalEventDrawers';

export function DriverOccurrenceInbox({shortagesOnly=false}:{shortagesOnly?:boolean}){
 const {user}=useAuth(),{currentTenant,currentRole,loading,switchingTenant}=useTenant();
 if(!user||!currentTenant||loading||switchingTenant||!['owner','admin','operator'].includes(currentRole??''))return null;
 return <Inbox key={`${currentTenant.id}:${user.id}:${currentRole}`} shortagesOnly={shortagesOnly}/>;
}
function Inbox({shortagesOnly}:{shortagesOnly:boolean}){
 const query=useOperationalEventsFiltered({status:'open'});
 const rows=!query.error&&query.isFetchedAfterMount?(query.data??[]).filter(event=>{
  const payload=event.payload&&typeof event.payload==='object'&&!Array.isArray(event.payload)?event.payload:{};
  return payload.source==='driver_app'&&String(event.event_type)!=='delivered'&&(!shortagesOnly||['missing_goods','missing_goods_fractional'].includes(event.event_type));
 }):[];
 return <Card><CardHeader className="pb-3"><CardTitle className="text-base">{shortagesOnly?'Relatos de falta recebidos do motorista':'Relatos recebidos do app do motorista'}</CardTitle>
  <p className="text-sm text-muted-foreground">Relatos em análise, antes da apuração ou finalização. Você pode copiar o texto para o cliente.</p></CardHeader><CardContent className="space-y-3">
  {query.error?<p role="alert">Não foi possível consultar os relatos. <button className="underline" onClick={()=>void query.refetch()}>Tentar novamente</button></p>
   :!query.isFetchedAfterMount?<p role="status">Atualizando relatos dos motoristas…</p>:rows.length===0?<p className="text-sm text-muted-foreground">Nenhum relato pendente nesta consulta.</p>:<>
    <p className="text-sm">{rows.length} relato(s) em análise{rows.length>10?' · 10 mais recentes abaixo':''}.</p>
    {rows.slice(0,10).map(event=><details key={event.id} className="rounded border p-3"><summary className="cursor-pointer text-sm font-medium">{eventDisplayLabel(event)} · {event.drivers?.name||'Motorista'}{event.loads?.load_number?` · Carga ${event.loads.load_number}`:''}</summary><div className="mt-3"><OccurrenceClientText event={event}/></div></details>)}
   </>}
  <Button asChild variant="outline"><Link to="/events">Abrir todas as ocorrências</Link></Button>
 </CardContent></Card>;
}

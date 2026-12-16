import {useEffect,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/integrations/supabase/client';
import {useTenant} from '@/hooks/useTenant';
import {useAuth} from '@/hooks/useAuth';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {LOAD_STATUS_LABELS,type LoadStatus} from '@/lib/status/loadStatus';
import {OPERATION_OUTCOME_LABELS,type OperationOutcome} from '@/lib/loads/operationDocumentOutcome';

import {parseDeliveryMonitor,groupMonitorCustomers} from '@/lib/loads/deliveryMonitor';
import {formatLoadNumber} from '@/lib/loads/loadNumberLabel';
const outcomeLabel=(value:string)=>value==='pending'?'Pendente':OPERATION_OUTCOME_LABELS[value as OperationOutcome]||'Em conferência';
export function DeliveryProgressMonitor(){
 const {currentTenant}=useTenant(),{user}=useAuth(),client=useQueryClient();const tenant=currentTenant?.id,actor=user?.id;
 const [search,setSearch]=useState(''),[filter,setFilter]=useState(''),[page,setPage]=useState(0),[days,setDays]=useState(30),[state,setState]=useState('active'),[connected,setConnected]=useState(false);
 const scope=useRef({tenant,actor});scope.current={tenant,actor};
 useEffect(()=>{const timer=setTimeout(()=>{setFilter(search.trim());setPage(0);},350);return()=>clearTimeout(timer);},[search]);
 useEffect(()=>{setPage(0);setConnected(false);if(!tenant||!actor||typeof supabase.channel!=='function')return;
  let timer:ReturnType<typeof setTimeout>|undefined;let alive=true;
  const refresh=()=>{if(!timer)timer=setTimeout(()=>{timer=undefined;if(alive)void client.invalidateQueries({queryKey:['delivery_progress_monitor',tenant,actor]});},500);};
  const channel=supabase.channel(`delivery-progress:${tenant}:${actor}`);
  for(const table of ['loads','fiscal_documents','load_items','delivery_document_outcomes','delivery_document_corrections','dispatch_stops'])channel.on('postgres_changes',{event:'*',schema:'public',table,filter:`tenant_id=eq.${tenant}`},refresh);
  channel.subscribe(status=>{if(alive)setConnected(status==='SUBSCRIBED');});
  return()=>{alive=false;if(timer)clearTimeout(timer);void supabase.removeChannel(channel);};
 },[tenant,actor,client]);
 const query=useQuery({queryKey:['delivery_progress_monitor',tenant,actor,filter,page,days,state],enabled:!!tenant&&!!actor,retry:false,refetchInterval:15000,queryFn:async({signal})=>{
  const {data,error}=await supabase.rpc('operations_delivery_monitor_v1' as never,{_tenant_id:tenant!,_search:filter,_page:page,_days:days,_state:state} as never).abortSignal(signal);
  if(error)throw error;if(scope.current.tenant!==tenant||scope.current.actor!==actor)throw new Error('A sessão mudou.');return parseDeliveryMonitor(data,tenant!,actor!);
 }});
 const data=query.isError?undefined:query.data;
 return <section className="rounded-xl border bg-card p-4 space-y-4" aria-label="Monitor de entregas">
  <div className="flex flex-wrap justify-between gap-2"><div><h2 className="text-lg font-semibold">Monitor de entregas</h2><p className="text-sm text-muted-foreground">Carga → clientes → notas e ocorrências. Somente registros confirmados no servidor.</p></div><Button variant="outline" disabled={query.isFetching||!tenant} onClick={()=>void query.refetch()}>{query.isFetching?'Atualizando…':'Atualizar agora'}</Button></div>
  <div className="grid gap-2 md:grid-cols-3"><Input aria-label="Pesquisar no monitor de entregas" placeholder="Carga, motorista, placa, cliente ou NF" value={search} onChange={e=>setSearch(e.target.value)}/>
   <select aria-label="Período do monitor" className="rounded-md border bg-background p-2" value={days} onChange={e=>{setDays(Number(e.target.value));setPage(0);}}><option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option><option value={0}>Todo o período</option></select>
   <select aria-label="Situação das cargas no monitor" className="rounded-md border bg-background p-2" value={state} onChange={e=>{setState(e.target.value);setPage(0);}}><option value="active">Em andamento</option><option value="delivered">Concluídas</option><option value="all">Todas</option></select></div>
  <p className="text-xs text-muted-foreground">{connected?'Conexão ao vivo ativa. ':''}Atualização automática a cada 15 segundos. {data?`Última consulta: ${new Date(data.updated_at).toLocaleTimeString('pt-BR')}. `:''}Baixas ainda salvas apenas no celular não entram nas contagens.</p>
  {query.isError?<p role="alert" className="text-destructive">Não foi possível atualizar o monitor. Clique em Atualizar agora para tentar novamente.</p>:query.isPending?<p role="status">Consultando cargas e entregas…</p>:data?<>
   <div className="grid gap-2 sm:grid-cols-3 text-sm"><p className="rounded bg-muted p-3"><strong>{data.summary.delivery_count}</strong> entregas · <strong>{data.summary.completed_count}</strong> realizadas · <strong>{data.summary.delivery_count-data.summary.completed_count}</strong> pendentes</p><p className="rounded bg-muted p-3"><strong>{data.summary.note_count}</strong> notas · <strong>{data.summary.delivered}</strong> entregues · <strong>{data.summary.pending}</strong> pendentes · <strong>{data.summary.not_delivered}</strong> com outro resultado</p><p className="rounded bg-muted p-3">Totais de todas as <strong>{data.total_count}</strong> cargas dos filtros. Entrega realizada: todas as suas notas têm um resultado registrado.</p></div>
   <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Carga / motorista</th><th>Placa</th><th>Situação</th><th>Entregas</th><th>Realizadas</th><th>Notas</th><th>Entregues</th><th>Pendentes</th><th>Outros resultados</th></tr></thead><tbody>{data.rows.map(load=><tr key={load.id} className="border-b align-top"><td className="p-2 min-w-72"><details><summary className="cursor-pointer font-medium"><span aria-hidden="true">＋ </span>Carga {formatLoadNumber(load.load_number)} · {load.driver_name||'Sem motorista'}</summary><div className="space-y-2 py-3">{groupMonitorCustomers(load.notes).map(([key,notes])=><details key={key} className="rounded border p-2"><summary className="cursor-pointer">{notes[0].recipient||'Cliente não informado'} · {notes[0].recipient_city||'Cidade não informada'} · {notes.length} NF(s) · {notes.filter(n=>n.outcome==='delivered').length} entregue(s) · {notes.filter(n=>n.outcome==='pending').length} pendente(s)</summary><div className="space-y-2 pt-2">{notes.map(n=><div key={n.id} className="rounded bg-muted p-2"><strong>NF {n.invoice_number||'Sem número'} — {outcomeLabel(n.outcome)}</strong><p>{n.remitter||'Fornecedor não informado'}</p>{n.occurred_at?<p>{new Date(n.occurred_at).toLocaleString('pt-BR')}</p>:null}{n.reason?<p className="whitespace-pre-wrap">Ocorrência / observação: {n.reason}</p>:null}</div>)}</div></details>)}{!load.notes.length?<p>Nenhuma NF vinculada a esta carga.</p>:null}</div></details></td><td>{load.plate||'—'}</td><td>{LOAD_STATUS_LABELS[load.status as LoadStatus]||'Em conferência'}</td><td>{load.delivery_count}</td><td>{load.completed_count}</td><td>{load.note_count}</td><td className="text-green-700">{load.delivered}</td><td>{load.pending}</td><td>{load.not_delivered}</td></tr>)}</tbody></table></div>
   {!data.rows.length?<p>Nenhuma carga encontrada com esses filtros.</p>:null}<div className="flex items-center justify-end gap-3"><Button variant="outline" disabled={page===0||query.isFetching} onClick={()=>setPage(p=>p-1)}>Anterior</Button><span className="text-sm">Página {page+1} de {Math.max(1,Math.ceil(data.total_count/25))}</span><Button variant="outline" disabled={(page+1)*25>=data.total_count||query.isFetching} onClick={()=>setPage(p=>p+1)}>Próxima</Button></div>
  </>:null}
 </section>;
}

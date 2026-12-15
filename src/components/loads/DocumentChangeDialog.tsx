import {documentRemovalRestrictions} from '@/lib/loads/documentRemovalRestrictions';
import {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/integrations/supabase/client';
import {useTenant} from '@/hooks/useTenant';
import {useAuth} from '@/hooks/useAuth';
import type {useLoadDocumentChanges} from '@/hooks/useLoadDocumentChanges';
import {hasDocumentChangeConflict,isRecord,parseDocumentChangeContext,type DocumentChangeResult} from '@/lib/loads/documentChanges';
import type {ReplanningTarget} from '@/lib/loads/replanning';
import {getErrorMessage} from '@/lib/errors';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {Button} from '@/components/ui/button';
import {Label} from '@/components/ui/label';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {LocationPicker} from '@/components/maps/LocationPicker';
import type {ResolvedLocation} from '@/lib/geocoding';
import {sameAddressDocumentStops,pendingDocumentAddresses} from '@/lib/loads/sameAddressDocumentStop';
export interface DocumentChangeSelection {action:'attach'|'detach';documentIds:string[]}
interface Props {
 api:ReturnType<typeof useLoadDocumentChanges>;loadId:string;selection:DocumentChangeSelection|null;
 onClose:()=>void;onConfirmed:(result:DocumentChangeResult)=>void;onFailure:(message:string)=>void;
 onRequestRedelivery?:(documentId:string)=>void;
}
export function DocumentChangeDialog({api,loadId,selection,onClose,onConfirmed,onFailure,onRequestRedelivery}:Props){
 const {currentTenant}=useTenant();const {user}=useAuth();
 const [choice,setChoice]=useState('');const [reason,setReason]=useState('');const [destination,setDestination]=useState('');
 const [location,setLocation]=useState<ResolvedLocation|null>(null);const [error,setError]=useState<string|null>(null);
 const selectionKey=selection?selection.action+':'+selection.documentIds.join(','):'';
 useEffect(()=>{setChoice('');setReason('');setDestination('');setLocation(null);setError(null);},[selectionKey,loadId,currentTenant?.id,user?.id]);
 const query=useQuery({queryKey:['load_document_change_context',currentTenant?.id,user?.id,loadId,selectionKey],
  enabled:!!selection&&!!currentTenant?.id&&!!user?.id,retry:false,staleTime:0,
  queryFn:async({signal})=>{
   const {data,error:failure}=await supabase.rpc('get_load_document_change_context',{
    _tenant_id:currentTenant!.id,_load_id:loadId,_document_ids:selection!.documentIds,
   }).abortSignal(signal);
   if(failure)throw failure;return {...parseDocumentChangeContext(data,loadId,selection!.documentIds),sameAddressStops:sameAddressDocumentStops(data,loadId),pendingAddresses:pendingDocumentAddresses(data,loadId),restrictions:selection!.action==='detach'?documentRemovalRestrictions(data):[],preservesFiscal:isRecord(data)&&Array.isArray(data.documents)&&data.documents.some(d=>isRecord(d)&&!!(d.cte_emitted_at||d.cte_emitted_outbound_id))};
  }});
 const trip=query.data?.loads.find(load=>load.id===loadId)?.trip_id;
 const stops=query.data?.stops.filter(stop=>stop.dispatch_trip_id===trip&&stop.status==='pending')??[];
 const unresolved=hasDocumentChangeConflict(api.pending,[loadId],selection?.documentIds)||!!api.recoveryError;
 const locked=!!query.error&&getErrorMessage(query.error).includes('load_locked');
 async function confirmDocumentChange(){
  setError(null);let sent=false;
  try{
   if(query.data?.restrictions.length)throw new Error('Esta nota exige revisão do vínculo fiscal ou do resultado de entrega antes de ser retirada.');
   if(!selection||!query.data||!reason.trim())throw new Error('Informe o motivo da alteração.');
   let target:ReplanningTarget|null=null;
   if(selection.action==='attach'){
    if(!choice)throw new Error('Escolha explicitamente o destino dos documentos.');
    if(choice.startsWith('copy:')){
     const stop=query.data.sameAddressStops.find(row=>row.id===choice.slice(5));
     if(!stop||selection.documentIds.length!==1)throw new Error('Atualize a composição e selecione o endereço novamente. Inclua uma nota por vez.');
     target=stop.target;
    }else if(choice==='new'||choice.startsWith('address:')){
     if(!destination.trim()||!location)throw new Error('Informe o endereço e confirme o ponto no mapa.');
     target={mode:'new',destination:destination.trim(),latitude:location.latitude,longitude:location.longitude,client_id:null,
      location_source:location.source,location_address:location.address||destination.trim(),location_provider:location.provider,
      location_accuracy_m:location.accuracy_m,location_confidence:location.confidence,location_audit:location.audit,geofence_radius_m:500};
    }else target=choice==='unassigned'?{mode:'unassigned'}:{mode:'existing',stop_id:choice};
   }
   sent=true;const result=await api.submit({load_id:loadId,document_ids:selection.documentIds,action:selection.action,
    revision:query.data.revision,reason:reason.trim(),target_stop:target});
   onClose();onConfirmed(result);
  }catch(failure){
   const message=getErrorMessage(failure,'Não foi possível confirmar a alteração.');setError(message);if(sent&&!(isRecord(failure)&&failure.outcome==='rejected'))onFailure(message);
   if(sent&&!(isRecord(failure)&&failure.outcome==='rejected'))onClose();
  }
 }
 return <Dialog open={!!selection} onOpenChange={open=>{if(!open&&!api.isPending)onClose();}}>
  <DialogContent><DialogHeader><DialogTitle>{selection?.action==='detach'?'Remover documentos da carga':'Incluir documentos na carga'}</DialogTitle>
   <DialogDescription>{selection?.documentIds.length??0} nota(s). A alteração inclui seus itens e vínculos de parada. Não haverá emissão fiscal nem confirmação de entrega.</DialogDescription>
  </DialogHeader>
  {query.isPending?<p role="status">Consultando composição e paradas…</p>:query.error?<div>
   {locked&&selection?.action==='detach'?<div role="alert" className="space-y-2 rounded border p-3 text-sm">
    <p className="font-semibold">A composição desta carga está bloqueada para retirada direta.</p>
    <p>Se a nota não foi entregue e precisa voltar para outra carga, solicite a liberação para nova programação. A administração confere e autoriza; o histórico fica preservado.</p>
    {selection.documentIds.length===1&&onRequestRedelivery?<Button variant="outline" onClick={()=>onRequestRedelivery(selection.documentIds[0])}>Solicitar liberação para nova carga</Button>:<p>Feche esta janela e use Reentrega na linha da nota para registrar a solicitação.</p>}
    <p className="text-xs">Após a autorização, localize a NF na pesquisa de notas sem carga em Mover Carga e escolha a carga de destino.</p>
   </div>:<p role="alert">{locked?'A carga já iniciou a viagem ou foi encerrada. Revise sua situação antes de alterar a composição.':getErrorMessage(query.error,'Falha ao consultar a composição.')}</p>}
   <Button variant="outline" onClick={()=>void query.refetch()}>Atualizar composição</Button>
  </div>:<div className="space-y-3">
   {selection?.action==='attach'?<div><p className="mb-2 text-xs text-muted-foreground">Em carga em andamento, inclua uma nota por vez. Escolha uma parada pendente do mesmo cliente ou crie uma nova parada com localização. As entregas anteriores permanecem no histórico.</p><Label htmlFor="document-change-target">Destino dos documentos</Label>
    <Select value={choice} onValueChange={value=>{setChoice(value);setError(null);if(value.startsWith('address:')){const source=query.data?.pendingAddresses.find(row=>row.id===value.slice(8));setDestination(source?.destination??'');setLocation(null);}}} disabled={api.isPending}>
     <SelectTrigger id="document-change-target"><SelectValue placeholder="Selecione explicitamente"/></SelectTrigger>
     <SelectContent>{trip?<>{stops.map(stop=><SelectItem key={stop.id} value={stop.id}>Parada {stop.stop_order}: {stop.destination}</SelectItem>)}
      {selection.documentIds.length===1?query.data?.sameAddressStops.map(stop=><SelectItem key={'copy:'+stop.id} value={'copy:'+stop.id}>Nova parada no mesmo endereço da Parada {stop.order}: {stop.target.destination}</SelectItem>):null}
      {selection.documentIds.length===1?query.data?.pendingAddresses.map(stop=><SelectItem key={'address:'+stop.id} value={'address:'+stop.id}>Nova parada nesse endereço — confirmar localização: Parada {stop.order}: {stop.destination}</SelectItem>):null}
      <SelectItem value="new">Nova parada com localização</SelectItem></>:<SelectItem value="unassigned">Carga sem viagem: planejar depois</SelectItem>}</SelectContent>
    </Select></div>:<p className="text-sm">Para corrigir uma nota colocada na carga errada, informe o motivo e confirme a retirada. Em carga despachada, a nota e a parada devem estar sem chegada, ocorrência ou baixa. A nota ficará sem carga para inclusão no romaneio correto, sem registrar reentrega.</p>}
   {choice.startsWith('copy:')?<p className="text-sm">Será criada uma parada separada no endereço escolhido. A nota terá seus próprios registros; as entregas anteriores permanecem intactas.</p>:null}
   {(choice==='new'||choice.startsWith('address:'))&&selection?.action==='attach'?<>
    {choice.startsWith('address:')?<p className="text-sm">Esta parada ainda não tem localização cadastrada. Complete o endereço, clique em Pesquisar endereço e confirme o ponto. A NF será incluída numa parada separada para seu fornecedor.</p>:null}
    <div><Label htmlFor="document-change-address">Destino da nova parada</Label><Input id="document-change-address" value={destination} onChange={e=>setDestination(e.target.value)} disabled={api.isPending}/></div>
    {currentTenant?<LocationPicker tenantId={currentTenant.id} address={destination} value={location}
     onAddressChange={setDestination} onChange={setLocation} disabled={api.isPending}/>:null}
   </>:null}
   {selection?.action==='detach'&&query.data?.preservesFiscal?<p className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">O CT-e emitido não impede o remanejo. A retirada altera somente a composição operacional: o CT-e continua vinculado à nota, com seus dados e histórico preservados. Depois, a nota poderá ser incluída em outra carga.</p>:null}
   {query.data?.restrictions.length?<div role="alert" className="space-y-2 rounded-md border border-warning/50 bg-warning/10 p-3 text-sm"><p className="font-semibold">Esta nota precisa de revisão antes de sair da carga</p><ul className="list-disc pl-4">{query.data.restrictions.map(row=><li key={row.id}>{row.label}: {row.reason}.</li>)}</ul><p>Peça à operação a revisão do resultado de entrega ou da NFS-e indicada. O CT-e emitido não bloqueia o remanejo.</p><p>Depois da revisão, reabra a carga e tente retirar a nota novamente.</p></div>:null}
   <div><Label htmlFor="document-change-reason">Motivo da alteração</Label><Textarea id="document-change-reason" value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000} disabled={api.isPending}/></div>
   {error?<p role="alert">{error}</p>:null}
   <Button onClick={()=>void confirmDocumentChange()} disabled={api.isPending||unresolved||query.isFetching||!!query.data?.restrictions.length}>{api.isPending?'Confirmando…':'Confirmar alteração'}</Button>
  </div>}
  </DialogContent>
 </Dialog>;
}

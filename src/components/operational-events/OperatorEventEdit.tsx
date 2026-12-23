import {useEffect,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/hooks/useAuth';
import {useTenant} from '@/hooks/useTenant';
import {useToast} from '@/hooks/use-toast';
import {EVENT_TYPES,EVENT_TYPE_LABELS,SEVERITY_LABELS,type OperationalEvent} from '@/hooks/useOperationalEvents';
import {useOperationDocumentContext} from '@/hooks/useOperationDocumentOutcomes';
import {OperationCorrectionDialog} from '@/components/loads/OperationCorrectionDialog';
import {OperationOutcomeDialog} from '@/components/loads/OperationOutcomeDialog';
import {OperationOutcomeRecoveryPanel} from '@/components/loads/OperationOutcomeRecoveryPanel';
import {RedeliveryDialog} from '@/components/loads/RedeliveryDialog';
import {OPERATION_OUTCOME_LABELS,operationResultMessage,type OperationOutcome} from '@/lib/loads/operationDocumentOutcome';
import {callOperatorEventRpc,operationalEventError} from '@/lib/operationalEvents/operatorEventCommands';
import {parseEventEditContext,readEventAmendment,sendEventAmendment,type EventAmendment} from '@/lib/operationalEvents/eventAmendment';
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';

const editableTypes=EVENT_TYPES.filter(type=>!['partial_delivery','return'].includes(type));
export function OperatorEventEdit({event,onConfirmed}:{event:OperationalEvent;onConfirmed:()=>void}){
 const {currentTenant,currentRole}=useTenant();const {user}=useAuth();
 if(!currentTenant||!user||!['owner','admin','operator'].includes(currentRole||''))return null;
 return <ScopedEventEdit key={`${currentTenant.id}:${user.id}:${event.id}`} event={event} tenant={currentTenant.id} actor={user.id} onConfirmed={onConfirmed}/>;
}
function ScopedEventEdit({event,tenant,actor,onConfirmed}:{event:OperationalEvent;tenant:string;actor:string;onConfirmed:()=>void}){
 const [mode,setMode]=useState<'edit'|'correction'|'outcome'|'redelivery'|null>(null);
 const [documentId,setDocumentId]=useState('');const [outcome,setOutcome]=useState<OperationOutcome>('delivered');
 const [kind,setKind]=useState('');const [severity,setSeverity]=useState('medium');const [description,setDescription]=useState('');const [reason,setReason]=useState('');
 const [revision,setRevision]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState<string|null>(null);
 const [pending,setPending]=useState<EventAmendment|null>(null);const [recoveryError,setRecoveryError]=useState<string|null>(null);
 const mounted=useRef(true);const {currentTenant}=useTenant();const {user}=useAuth();const scope=useRef({tenant:currentTenant?.id,actor:user?.id});scope.current={tenant:currentTenant?.id,actor:user?.id};
 const queryClient=useQueryClient();const {toast}=useToast();
 useEffect(()=>{mounted.current=true;try{setPending(readEventAmendment(localStorage,tenant,actor,event.id));}catch{setRecoveryError('Não foi possível ler a edição pendente. Nenhum novo envio será iniciado.');}return()=>{mounted.current=false;};},[tenant,actor,event.id]);
 const context=useQuery({queryKey:['operator_event_edit_context',tenant,actor,event.id],enabled:!!mode,retry:false,
  queryFn:async({signal})=>{const {data,error}=await callOperatorEventRpc('get_operator_event_edit_context_v1',{_tenant_id:tenant,_event_id:event.id},signal);if(error)throw error;return parseEventEditContext(data,tenant,actor,event.id);}});
 const data=context.data;const selectedDocument=data?.documents.find(doc=>doc.id===documentId);
 const documentContext=useOperationDocumentContext(data?.event.load_id||'',documentId);
 useEffect(()=>{
  if(!data||revision)return;
  setRevision(data.revision);setKind(data.event.event_type);setSeverity(data.event.severity);setDescription(data.event.description||'');
  if(data.documents.length===1)setDocumentId(data.documents[0].id);
 },[data,revision]);
 const assertScope=()=>{if(!mounted.current||scope.current.tenant!==tenant||scope.current.actor!==actor)throw new Error('A sessão ou empresa mudou. Recupere a edição na sessão original.');};
 const confirmed=()=>{
  void queryClient.invalidateQueries({queryKey:['operator_event_edit_context',tenant,actor,event.id]});
  for(const key of ['operational_events','operational_events_filtered','operational_event_history','driver_operational_event_history','portal_occurrences'])void queryClient.invalidateQueries({queryKey:[key]});
  setMode(null);onConfirmed();
 };
 const save=async()=>{
  if(busy||recoveryError||!data)return;setBusy(true);setError(null);
  try{
   const payload=pending||{version:1 as const,tenant_id:tenant,actor_id:actor,event_id:event.id,request_id:crypto.randomUUID(),revision,event_type:kind,severity:severity as EventAmendment['severity'],description:description.trim(),reason:reason.trim()};
   await sendEventAmendment(payload,localStorage,assertScope);assertScope();setPending(null);
   toast({title:'Ocorrência corrigida',description:'Alteração salva com histórico preservado.'});confirmed();
  }catch(failure){if(mounted.current){setError(operationalEventError(failure));try{setPending(readEventAmendment(localStorage,tenant,actor,event.id));}catch{setRecoveryError('Pedido pendente indisponível. Preserve os dados deste navegador.');}void context.refetch();}}
  finally{if(mounted.current)setBusy(false);}
 };
 const docReady=!!data?.event.load_id&&!!selectedDocument&&!!documentContext.data&&!documentContext.isFetching;
 return <>
  <Button size="sm" variant="outline" onClick={()=>{setRevision('');setError(null);setMode('edit');void context.refetch();}}>Editar ocorrência / baixa</Button>
  {pending&&<span className="ml-2 text-xs text-amber-700">Edição aguardando confirmação</span>}
  {mode==='edit'&&<Dialog open onOpenChange={open=>{if(!open&&!busy)setMode(null);}}><DialogContent className="max-h-[90dvh] overflow-y-auto">
   <DialogHeader><DialogTitle>Editar ocorrência e resultado</DialogTitle><DialogDescription>Disponível também após a conclusão. As alterações ficam no histórico da operação.</DialogDescription></DialogHeader>
   <OperationOutcomeRecoveryPanel/>
   {context.isPending&&<p role="status">Carregando ocorrência…</p>}
   {context.error&&<div role="alert">{operationalEventError(context.error)} <Button variant="outline" onClick={()=>void context.refetch()}>Tentar novamente</Button></div>}
   {data&&<>
    <fieldset disabled={busy||!!pending||!!recoveryError} className="space-y-3">
     <div><Label htmlFor="event-edit-type">Tipo da ocorrência</Label><select id="event-edit-type" className="w-full rounded border bg-background p-2" value={kind} disabled={!data.can_change_type} onChange={e=>setKind(e.target.value)}>
      {!editableTypes.some(type=>type===kind)&&<option value={kind}>{EVENT_TYPE_LABELS[kind]||kind}</option>}
      {editableTypes.map(type=><option key={type} value={type}>{EVENT_TYPE_LABELS[type]}</option>)}
     </select>{!data.can_change_type&&<p className="text-xs text-muted-foreground">Para mudar a baixa, use Corrigir resultado abaixo. Reentregas mantêm sua autorização própria.</p>}</div>
     <div><Label htmlFor="event-edit-severity">Prioridade</Label><select id="event-edit-severity" className="w-full rounded border bg-background p-2" value={severity} onChange={e=>setSeverity(e.target.value)}>{Object.entries(SEVERITY_LABELS).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
     <div><Label htmlFor="event-edit-description">Relato corrigido</Label><Textarea id="event-edit-description" maxLength={4000} value={description} onChange={e=>setDescription(e.target.value)}/></div>
     <div><Label htmlFor="event-edit-reason">Motivo da alteração</Label><Textarea id="event-edit-reason" maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></div>
    </fieldset>
    {revision&&revision!==data.revision&&!pending&&<div role="alert">A ocorrência mudou. Confira os dados atuais antes de salvar. <Button variant="outline" onClick={()=>{setRevision(data.revision);setKind(data.event.event_type);setSeverity(data.event.severity);setDescription(data.event.description||'');}}>Carregar versão atual</Button></div>}
    <section className="space-y-2 rounded border p-3" aria-label="Correção da baixa por nota">
     <h3 className="font-semibold">Corrigir resultado ou preparar reentrega</h3>
     <p className="text-xs">Selecione a nota. A correção vale somente para ela; as demais notas e seus canhotos são preservados.</p>
     <Label htmlFor="event-edit-document">Nota fiscal</Label><select id="event-edit-document" className="w-full rounded border bg-background p-2" value={documentId} disabled={busy||!!pending||!!recoveryError} onChange={e=>setDocumentId(e.target.value)}><option value="">Selecione a nota</option>{data.documents.map(doc=><option key={doc.id} value={doc.id}>NF {doc.invoice_number||doc.id}</option>)}</select>
     {!data.documents.length&&<p className="text-xs">Esta ocorrência não tem nota vinculada. Localize a nota nos detalhes da carga para registrar seu resultado.</p>}
     {documentContext.error&&<p role="alert">{operationalEventError(documentContext.error)}</p>}
     {docReady&&!documentContext.data?.current_outcome_id&&<div><Label htmlFor="event-new-result">Resultado a registrar</Label><select id="event-new-result" className="w-full rounded border bg-background p-2" value={outcome} onChange={e=>setOutcome(e.target.value as OperationOutcome)}>{Object.entries(OPERATION_OUTCOME_LABELS).filter(([value])=>value!=='partial_delivery').map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>}
     <Button variant="outline" disabled={!docReady||busy||!!pending||!!recoveryError} onClick={()=>setMode(documentContext.data?.current_outcome_id?'correction':'outcome')}>Corrigir resultado</Button>
     <Button variant="outline" disabled={!docReady||busy||!!pending||!!recoveryError} onClick={()=>setMode('redelivery')}>Reentrega</Button>
     {selectedDocument?.invoice_number&&data.event.load_id?<Button variant="outline" asChild><a target="_blank" rel="noopener noreferrer"
      href={`/delivery-receipts?${new URLSearchParams({nf:selectedDocument.invoice_number,load_id:data.event.load_id})}`}>Corrigir foto do canhoto</a></Button>:null}
     <p className="text-xs text-muted-foreground">Para trocar somente a foto, use Corrigir foto do canhoto. Não é necessário corrigir o resultado nem reabrir a carga.</p>
    </section>
    {data.history.length>0&&<details><summary>Histórico das edições</summary>{data.history.map(row=><div key={row.id} className="my-2 rounded border p-2 text-xs"><p>{new Date(row.created_at).toLocaleString('pt-BR')} · {row.reason}</p><p className="whitespace-pre-wrap">Relato anterior: {row.previous_description||'—'}</p></div>)}</details>}
   </>}
   {(error||recoveryError)&&<p role="alert">{error||recoveryError}</p>}
   <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setMode(null)}>Fechar</Button><Button disabled={busy||!data||!!recoveryError||!pending&&(context.isFetching||revision!==data.revision||description.trim().length<5||reason.trim().length<5)} onClick={()=>void save()}>{busy?'Salvando…':pending?'Recuperar edição pendente':'Salvar edição do relato'}</Button></DialogFooter>
  </DialogContent></Dialog>}
  {mode==='correction'&&selectedDocument&&data?.event.load_id&&<OperationCorrectionDialog loadId={data.event.load_id} documentId={documentId} invoiceNumber={selectedDocument.invoice_number||''} onClose={()=>setMode('edit')} onConfirmed={result=>{toast({title:operationResultMessage(result)});confirmed();}}/>}
  {mode==='outcome'&&selectedDocument&&data?.event.load_id&&
   <OperationOutcomeDialog loadId={data.event.load_id} documentId={documentId} invoiceNumber={selectedDocument.invoice_number||''} outcome={outcome} onClose={()=>setMode('edit')} onConfirmed={result=>{toast({title:operationResultMessage(result)});confirmed();}}/>
  }
  {mode==='redelivery'&&selectedDocument&&data?.event.load_id&&<RedeliveryDialog loadId={data.event.load_id} documentId={documentId} invoiceNumber={selectedDocument.invoice_number||''} onClose={()=>setMode('edit')} onPlanningReleased={()=>{toast({title:'Nota liberada para nova programação',description:'Alteração registrada no histórico.'});confirmed();}} onConfirmed={()=>{toast({title:'Reentrega registrada',description:'Confira a nova programação em Agrupar NF-es.'});confirmed();}}/>}
 </>;
}

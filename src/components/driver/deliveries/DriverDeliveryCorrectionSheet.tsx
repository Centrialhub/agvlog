import {useEffect,useRef,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {z} from 'zod';
import {supabase} from '@/integrations/supabase/client';
import type {Json} from '@/integrations/supabase/types';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
import {Sheet,SheetContent,SheetHeader,SheetTitle,SheetDescription} from '@/components/ui/sheet';
import DeliveryReceiptScanner from '@/components/driver/DeliveryReceiptScanner';
import {useDriverDeliveryEventDraft} from '@/hooks/useDriverDeliveryEventDraft';
import {useToast} from '@/hooks/use-toast';
import {createDeliverySubmission,enqueueDeliveryImmediately,deliveryErrorMessage,invalidateDeliveryQueries} from '@/lib/driver/driverDeliverySubmission';
import {driverDeliveryOfflineStore} from '@/lib/driver/driverDeliveryOfflineStore';
import {DRIVER_DELIVERY_CONFIRMED,type DriverDeliveryConfirmation} from '@/lib/driver/driverDeliveryConfirmation';
import {baselineReceiptScanQualityPolicy,resolveReceiptScanQualityPolicy} from '@/lib/driver/receiptQualityPolicy';
import {confirmReceiptScanQuality} from '@/lib/driver/receiptScan';
import {deliveryToday,isValidDeliveryDate} from '@/lib/driver/deliveryDate';
import type {DriverStop} from './driverDeliveryEvents';
import {requestWithDeadline} from '@/lib/requestWithDeadline';

const noteSchema=z.object({document_id:z.string().guid(),invoice_number:z.string().nullable(),remitter:z.string().nullable().optional(),remitter_cnpj:z.string().nullable().optional(),load_id:z.string().guid(),
 correction_of:z.string().guid(),revision:z.string().regex(/^[0-9a-f]{64}$/),outcome:z.enum(['delivered','partial_delivery','returned','refused','failed','not_delivered']),
 receiver_name:z.string(),receiver_document:z.string(),delivery_date:z.string(),entry_mode:z.enum(['event','all_delivered']),
 photo_paths:z.array(z.string()),returned_items:z.record(z.string(),z.number()),
 items:z.array(z.object({id:z.string().guid(),description:z.string().nullable(),quantity:z.number().positive(),unit:z.string().nullable()}))});
const pageSchema=z.object({tenant_id:z.string().guid(),actor_id:z.string().guid(),trip_id:z.string().guid(),stop_id:z.string().guid(),documents:z.array(noteSchema)});
type CorrectionRpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const rpc=(supabase.rpc as unknown as CorrectionRpc).bind(supabase);
type Props={stop:DriverStop|null;tenantId:string;actorId:string;onClose:()=>void};

export function DriverDeliveryCorrectionSheet({stop,tenantId,actorId,onClose}:Props){
 const draft=useDriverDeliveryEventDraft(),qc=useQueryClient(),{toast}=useToast();
 const [selected,setSelected]=useState('');
 const [savedRequestId,setSavedRequestId]=useState<string|null>(null);
 const attempt=useRef<ReturnType<typeof createDeliverySubmission>|null>(null);
 const acknowledged=useRef(false);
 const identity=`${tenantId}:${actorId}:${stop?.dispatch_trip_id}:${stop?.id}`;
 const current=useRef(identity);current.current=identity;
 useEffect(()=>{setSelected('');setSavedRequestId(null);attempt.current=null;acknowledged.current=false;},[identity]);
 const queue=useQuery({queryKey:['driver_delivery_correction_queue',tenantId,actorId,stop?.dispatch_trip_id,stop?.id],enabled:!!stop,retry:false,
  refetchInterval:query=>query.state.data?.length?1500:false,
  queryFn:async()=>(await driverDeliveryOfflineStore.list(tenantId,actorId)).filter(row=>row.tripId===stop!.dispatch_trip_id&&row.stopId===stop!.id&&!!row.details.correction_payload)});
 const context=useQuery({queryKey:['driver_delivery_corrections',tenantId,actorId,stop?.dispatch_trip_id,stop?.id],enabled:!!stop,
  retry:false,queryFn:async()=>{const {data,error}=await requestWithDeadline(()=>rpc('get_driver_delivery_correction_context_v1',{_stop_id:stop!.id}),8000);if(error)throw error;
   const page=pageSchema.parse(data);if(page.tenant_id!==tenantId||page.actor_id!==actorId||page.stop_id!==stop!.id||page.trip_id!==stop!.dispatch_trip_id)throw Error('Correção incompatível com a sessão.');return page;}});
 const quality=useQuery({queryKey:['driver_receipt_quality_policy',tenantId,stop?.client_id,stop?.id],enabled:!!stop,
  retry:false,queryFn:()=>resolveReceiptScanQualityPolicy(tenantId,stop!.client_id,stop!.id)});
 const note=context.data?.documents.find(doc=>doc.document_id===selected);
 const pending=queue.data?.find(row=>{const payload=row.details.correction_payload;return payload&&typeof payload==='object'&&!Array.isArray(payload)&&payload.document_id===selected;});
 const locked=!!pending||!!savedRequestId;
 const confirmed=(generation:string)=>{
  if(current.current!==generation||acknowledged.current)return;
  acknowledged.current=true;
  toast({title:'Correção confirmada',description:'A alteração e o canhoto foram confirmados pelo servidor.'});
  void invalidateDeliveryQueries(qc);onClose();
 };
 const queuedRequestId=savedRequestId??pending?.requestId;
 useEffect(()=>{
  const onConfirmed=(event:Event)=>{
   const detail=(event as CustomEvent<DriverDeliveryConfirmation>).detail;
   if(queuedRequestId&&detail?.requestId===queuedRequestId&&detail.tenantId===tenantId&&detail.actorId===actorId&&detail.stopId===stop?.id)confirmed(identity);
  };
  window.addEventListener(DRIVER_DELIVERY_CONFIRMED,onConfirmed);
  return()=>window.removeEventListener(DRIVER_DELIVERY_CONFIRMED,onConfirmed);
 });
 const choose=(id:string)=>{
  draft.reset();setSelected(id);setSavedRequestId(null);attempt.current=null;acknowledged.current=false;
  const doc=context.data?.documents.find(item=>item.document_id===id);if(!doc)return;
  draft.setReceiverName(doc.receiver_name);draft.setReceiverDoc(doc.receiver_document);draft.setDeliveryDate(doc.delivery_date);draft.setReturnedItems(doc.returned_items);
 };
 const receiverRequired=note?.outcome==='delivered'||note?.outcome==='partial_delivery';
 const photoRequired=note?.entry_mode==='all_delivered'&&note?.outcome==='delivered';
 const partialValid=note?.outcome!=='partial_delivery'||note.items.every(item=>Number.isFinite(draft.returnedItems[item.id]??0)&&(draft.returnedItems[item.id]??0)>=0&&(draft.returnedItems[item.id]??0)<=item.quantity)
  &&Object.entries(draft.returnedItems).every(([id,qty])=>qty===0||note.items.some(item=>item.id===id))
  &&Object.values(draft.returnedItems).reduce((a,b)=>a+b,0)>0&&Object.values(draft.returnedItems).reduce((a,b)=>a+b,0)<note.items.reduce((sum,item)=>sum+item.quantity,0);
 const reason=draft.notes.trim()||(draft.receiptScan?.quality.accepted?'Atualização do canhoto da nota fiscal':'');
 const valid=!!note&&queue.isSuccess&&!locked&&isValidDeliveryDate(draft.deliveryDate)&&reason.length>=5
  &&partialValid&&(!receiverRequired||draft.receiverName.trim().length>=2)&&(!photoRequired||!!draft.receiptScan?.quality.accepted||!!note.photo_paths.length);
 const submit=useMutation({mutationFn:async()=>{
  if(!stop||!note||!valid)throw Error('Confira a nota e os dados da correção.');
  const generation=identity;
  if(!attempt.current){
   const correction={tenant_id:tenantId,load_id:note.load_id,document_id:note.document_id,stop_id:stop.id,
    revision:note.revision,correction_of:note.correction_of,outcome:note.outcome,reason,
    occurred_at:`${draft.deliveryDate}T03:00:00.000Z`,delivery_date:draft.deliveryDate,entry_mode:note.entry_mode,
    returned_items:note.outcome==='partial_delivery'?Object.fromEntries(Object.entries(draft.returnedItems).filter(([,qty])=>qty>0)):{}};
   const keys:Record<string,string>={delivered:'entregue',partial_delivery:'devolucao_parcial',returned:'devolucao_total',refused:'cliente_recusou',failed:'cliente_estava_fora',not_delivered:'cliente_estava_fora'};
   attempt.current=createDeliverySubmission({tenantId,actorId,tripId:stop.dispatch_trip_id,stopId:stop.id,expectedStatus:stop.status,eventKey:keys[note.outcome],photos:[],
    receiptScan:draft.receiptScan?confirmReceiptScanQuality(draft.receiptScan):null,signatureDataUrl:null,
    details:{correction_payload:correction as unknown as Json,correction_photo_paths:note.photo_paths,notes:reason,
     receiver_name:draft.receiverName.trim(),receiver_document:draft.receiverDoc.trim(),delivery_date:draft.deliveryDate}});
  }
  const result=await enqueueDeliveryImmediately(attempt.current,()=>confirmed(generation));return {result,generation};
 },onSuccess:({result,generation})=>{
  if(current.current!==generation||acknowledged.current)return;
  if(result.queued){
   setSavedRequestId(result.request_id);void queue.refetch();
   toast({title:result.needs_attention?'Correção requer conferência':'Correção salva no aparelho',description:'A foto está preservada. A confirmação será exibida quando o servidor aceitar o envio.',variant:result.needs_attention?'destructive':undefined});
  }
 },onError:error=>toast({title:'Não foi possível salvar a correção',description:deliveryErrorMessage(error),variant:'destructive'})});
 return <Sheet open={!!stop} onOpenChange={open=>{if(!open&&!submit.isPending)onClose();}}><SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl">
  <SheetHeader><SheetTitle>Corrigir baixa</SheetTitle><SheetDescription>Corrija uma nota por vez. A baixa anterior e os canhotos anteriores permanecem no histórico.</SheetDescription></SheetHeader>
  {context.isPending?<p role="status">Consultando baixas…</p>:context.error?<div role="alert"><p>{deliveryErrorMessage(context.error)}</p><Button onClick={()=>void context.refetch()}>Tentar novamente</Button></div>:<div className="space-y-4 pt-4">
   <Label htmlFor="correction-invoice">Nota fiscal</Label><select id="correction-invoice" className="h-11 w-full rounded border bg-background px-3" value={selected} onChange={e=>choose(e.target.value)} disabled={submit.isPending||!!savedRequestId}>
    <option value="">Selecione a nota</option>{context.data?.documents.map(doc=><option key={doc.document_id} value={doc.document_id}>NF {doc.invoice_number??doc.document_id.slice(0,8)}{doc.remitter?' — '+doc.remitter:''}{doc.remitter_cnpj?' · '+doc.remitter_cnpj:''}</option>)}
   </select>
   {!context.data?.documents.length&&<p>Não há baixas feitas por você nesta entrega para corrigir.</p>}
   {queue.error&&<p role="alert">Não foi possível conferir os envios já salvos. <Button variant="outline" onClick={()=>void queue.refetch()}>Tentar novamente</Button></p>}
   {note&&locked&&<div role="status" className="space-y-2 rounded border border-primary/30 bg-primary/5 p-3">
    <p className="font-medium">{pending?.state==='needs_attention'?'Correção requer conferência':'Correção salva — aguardando confirmação'}</p>
    <p className="text-sm">{pending?.attention?.message||'A foto está salva neste aparelho. Não é necessário fotografar ou salvar novamente.'}</p>
    <a href="/driver/sync" className="text-sm underline">Conferir envio</a>
    <Button variant="outline" className="w-full" onClick={onClose}>Continuar outras entregas</Button>
   </div>}
   {note&&<fieldset className="space-y-4" disabled={submit.isPending||locked}>
    <Label htmlFor="correction-date">Data da entrega</Label><Input id="correction-date" type="date" max={deliveryToday()} value={draft.deliveryDate} onChange={e=>draft.setDeliveryDate(e.target.value)}/>
    <Label htmlFor="correction-receiver">Recebedor{receiverRequired?' *':''}</Label><Input id="correction-receiver" value={draft.receiverName} onChange={e=>draft.setReceiverName(e.target.value)} maxLength={160}/>
    <Label htmlFor="correction-document">Documento do recebedor</Label><Input id="correction-document" value={draft.receiverDoc} onChange={e=>draft.setReceiverDoc(e.target.value)} maxLength={80}/>
    {note.outcome==='partial_delivery'&&<div className="space-y-2"><p>Itens devolvidos</p>{note.items.map(item=><Label key={item.id} className="block">{item.description??'Produto'} — máximo {item.quantity} {item.unit??''}<Input type="number" min="0" max={item.quantity} step="any" value={draft.returnedItems[item.id]??0} onChange={e=>draft.setReturnedItems({...draft.returnedItems,[item.id]:Number(e.target.value)})}/></Label>)}</div>}
    {note.photo_paths.length>0&&<p className="text-sm">Canhoto já anexado. Ele será mantido se você não tirar outra foto.</p>}
    {quality.isPending?<p role="status">Preparando a câmera…</p>:quality.error?<div role="alert"><p>Não foi possível preparar a câmera.</p><Button onClick={()=>void quality.refetch()}>Tentar novamente</Button></div>:<DeliveryReceiptScanner required={photoRequired&&!note.photo_paths.length} value={draft.receiptScan} qualityPolicy={quality.data??baselineReceiptScanQualityPolicy(tenantId,stop?.client_id??null)} onChange={draft.setReceiptScan} onError={message=>toast({title:message,variant:'destructive'})}/>}
    <Label htmlFor="correction-reason">O que está corrigindo?{draft.receiptScan?.quality.accepted?' (opcional ao anexar canhoto)':' *'}</Label><Textarea id="correction-reason" value={draft.notes} onChange={e=>draft.setNotes(e.target.value)} placeholder={draft.receiptScan?.quality.accepted?'Atualização do canhoto da nota fiscal':'Descreva a correção com pelo menos cinco caracteres'} maxLength={2000}/>
    {!locked&&note&&!valid&&<p role="status" className="text-sm text-amber-700">{!queue.isSuccess?'Conferindo envios salvos…':!isValidDeliveryDate(draft.deliveryDate)?'Informe uma data válida.':receiverRequired&&draft.receiverName.trim().length<2?'Informe o recebedor.':photoRequired&&!draft.receiptScan?.quality.accepted&&!note.photo_paths.length?'Tire a foto do canhoto desta nota.':!partialValid?'Confira as quantidades devolvidas.':'Informe o motivo da correção ou anexe o canhoto.'}</p>}
    <Button className="w-full" disabled={!valid||submit.isPending} onClick={()=>submit.mutate()}>{submit.isPending?'Salvando…':'Salvar correção'}</Button>
   </fieldset>}
  </div>}
 </SheetContent></Sheet>;
}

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
import {createDeliverySubmission,deliveryErrorMessage,invalidateDeliveryQueries,replayPendingDeliverySubmissions} from '@/lib/driver/driverDeliverySubmission';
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
const rpc=(name:string,args:Record<string,unknown>)=>(supabase.rpc as unknown as (name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>).call(supabase,name,args);
type Props={stop:DriverStop|null;tenantId:string;actorId:string;onClose:()=>void};

export function DriverDeliveryCorrectionSheet({stop,tenantId,actorId,onClose}:Props){
 const draft=useDriverDeliveryEventDraft(),qc=useQueryClient(),{toast}=useToast();
 const [selected,setSelected]=useState('');
 const attempt=useRef<ReturnType<typeof createDeliverySubmission>|null>(null);
 const identity=`${tenantId}:${actorId}:${stop?.dispatch_trip_id}:${stop?.id}`;
 const current=useRef(identity);current.current=identity;
 useEffect(()=>{setSelected('');attempt.current=null;},[identity]);
 const context=useQuery({queryKey:['driver_delivery_corrections',tenantId,actorId,stop?.dispatch_trip_id,stop?.id],enabled:!!stop,
  retry:false,queryFn:async()=>{const {data,error}=await requestWithDeadline(()=>rpc('get_driver_delivery_correction_context_v1',{_stop_id:stop!.id}),8000);if(error)throw error;
   const page=pageSchema.parse(data);if(page.tenant_id!==tenantId||page.actor_id!==actorId||page.stop_id!==stop!.id||page.trip_id!==stop!.dispatch_trip_id)throw Error('Correção incompatível com a sessão.');return page;}});
 const quality=useQuery({queryKey:['driver_receipt_quality_policy',tenantId,stop?.client_id,stop?.id],enabled:!!stop,
  retry:false,queryFn:()=>resolveReceiptScanQualityPolicy(tenantId,stop!.client_id,stop!.id)});
 const note=context.data?.documents.find(doc=>doc.document_id===selected);
 const choose=(id:string)=>{
  draft.reset();setSelected(id);attempt.current=null;
  const doc=context.data?.documents.find(item=>item.document_id===id);if(!doc)return;
  draft.setReceiverName(doc.receiver_name);draft.setReceiverDoc(doc.receiver_document);draft.setDeliveryDate(doc.delivery_date);draft.setReturnedItems(doc.returned_items);
 };
 const receiverRequired=note?.outcome==='delivered'||note?.outcome==='partial_delivery';
 const photoRequired=note?.entry_mode==='all_delivered'&&note?.outcome==='delivered';
 const partialValid=note?.outcome!=='partial_delivery'||note.items.every(item=>Number.isFinite(draft.returnedItems[item.id]??0)&&(draft.returnedItems[item.id]??0)>=0&&(draft.returnedItems[item.id]??0)<=item.quantity)
  &&Object.entries(draft.returnedItems).every(([id,qty])=>qty===0||note.items.some(item=>item.id===id))
  &&Object.values(draft.returnedItems).reduce((a,b)=>a+b,0)>0&&Object.values(draft.returnedItems).reduce((a,b)=>a+b,0)<note.items.reduce((sum,item)=>sum+item.quantity,0);
 const valid=!!note&&isValidDeliveryDate(draft.deliveryDate)&&draft.notes.trim().length>=5
  &&partialValid&&(!receiverRequired||draft.receiverName.trim().length>=2)&&(!photoRequired||!!draft.receiptScan?.quality.accepted||!!note.photo_paths.length);
 const submit=useMutation({mutationFn:async()=>{
  if(!stop||!note||!valid)throw Error('Confira a nota e os dados da correção.');
  const generation=identity;
  if(!attempt.current){
   const correction={tenant_id:tenantId,load_id:note.load_id,document_id:note.document_id,stop_id:stop.id,
    revision:note.revision,correction_of:note.correction_of,outcome:note.outcome,reason:draft.notes.trim(),
    occurred_at:`${draft.deliveryDate}T03:00:00.000Z`,delivery_date:draft.deliveryDate,entry_mode:note.entry_mode,
    returned_items:note.outcome==='partial_delivery'?Object.fromEntries(Object.entries(draft.returnedItems).filter(([,qty])=>qty>0)):{}};
   const keys:Record<string,string>={delivered:'entregue',partial_delivery:'devolucao_parcial',returned:'devolucao_total',refused:'cliente_recusou',failed:'cliente_estava_fora',not_delivered:'cliente_estava_fora'};
   attempt.current=createDeliverySubmission({tenantId,actorId,tripId:stop.dispatch_trip_id,stopId:stop.id,expectedStatus:stop.status,eventKey:keys[note.outcome],photos:[],
    receiptScan:draft.receiptScan?confirmReceiptScanQuality(draft.receiptScan):null,signatureDataUrl:null,
    details:{correction_payload:correction as unknown as Json,correction_photo_paths:note.photo_paths,notes:draft.notes.trim(),
     receiver_name:draft.receiverName.trim(),receiver_document:draft.receiverDoc.trim(),delivery_date:draft.deliveryDate}});
  }
  const result=await attempt.current.enqueue();return {result,generation};
 },onSuccess:({generation})=>{
  if(current.current!==generation)return;
  toast({title:'Correção salva no aparelho',description:'A confirmação aparece após a sincronização. O registro anterior será preservado.'});
  onClose();void replayPendingDeliverySubmissions(tenantId,actorId).then(()=>invalidateDeliveryQueries(qc));
 },onError:error=>toast({title:'Não foi possível salvar a correção',description:deliveryErrorMessage(error),variant:'destructive'})});
 return <Sheet open={!!stop} onOpenChange={open=>{if(!open&&!submit.isPending)onClose();}}><SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl">
  <SheetHeader><SheetTitle>Corrigir baixa</SheetTitle><SheetDescription>Corrija uma nota por vez. A baixa anterior e os canhotos anteriores permanecem no histórico.</SheetDescription></SheetHeader>
  {context.isPending?<p role="status">Consultando baixas…</p>:context.error?<div role="alert"><p>{deliveryErrorMessage(context.error)}</p><Button onClick={()=>void context.refetch()}>Tentar novamente</Button></div>:<div className="space-y-4 pt-4">
   <Label htmlFor="correction-invoice">Nota fiscal</Label><select id="correction-invoice" className="h-11 w-full rounded border bg-background px-3" value={selected} onChange={e=>choose(e.target.value)} disabled={submit.isPending}>
    <option value="">Selecione a nota</option>{context.data?.documents.map(doc=><option key={doc.document_id} value={doc.document_id}>NF {doc.invoice_number??doc.document_id.slice(0,8)}{doc.remitter?' — '+doc.remitter:''}{doc.remitter_cnpj?' · '+doc.remitter_cnpj:''}</option>)}
   </select>
   {!context.data?.documents.length&&<p>Não há baixas feitas por você nesta entrega para corrigir.</p>}
   {note&&<fieldset className="space-y-4" disabled={submit.isPending}>
    <Label htmlFor="correction-date">Data da entrega</Label><Input id="correction-date" type="date" max={deliveryToday()} value={draft.deliveryDate} onChange={e=>draft.setDeliveryDate(e.target.value)}/>
    <Label htmlFor="correction-receiver">Recebedor{receiverRequired?' *':''}</Label><Input id="correction-receiver" value={draft.receiverName} onChange={e=>draft.setReceiverName(e.target.value)} maxLength={160}/>
    <Label htmlFor="correction-document">Documento do recebedor</Label><Input id="correction-document" value={draft.receiverDoc} onChange={e=>draft.setReceiverDoc(e.target.value)} maxLength={80}/>
    {note.outcome==='partial_delivery'&&<div className="space-y-2"><p>Itens devolvidos</p>{note.items.map(item=><Label key={item.id} className="block">{item.description??'Produto'} — máximo {item.quantity} {item.unit??''}<Input type="number" min="0" max={item.quantity} step="any" value={draft.returnedItems[item.id]??0} onChange={e=>draft.setReturnedItems({...draft.returnedItems,[item.id]:Number(e.target.value)})}/></Label>)}</div>}
    {note.photo_paths.length>0&&<p className="text-sm">Canhoto já anexado. Ele será mantido se você não tirar outra foto.</p>}
    {quality.isPending?<p role="status">Preparando a câmera…</p>:quality.error?<div role="alert"><p>Não foi possível preparar a câmera.</p><Button onClick={()=>void quality.refetch()}>Tentar novamente</Button></div>:<DeliveryReceiptScanner required={photoRequired&&!note.photo_paths.length} value={draft.receiptScan} qualityPolicy={quality.data??baselineReceiptScanQualityPolicy(tenantId,stop?.client_id??null)} onChange={draft.setReceiptScan} onError={message=>toast({title:message,variant:'destructive'})}/>}
    <Label htmlFor="correction-reason">O que está corrigindo? *</Label><Textarea id="correction-reason" value={draft.notes} onChange={e=>draft.setNotes(e.target.value)} maxLength={2000}/>
    <Button className="w-full" disabled={!valid||submit.isPending} onClick={()=>submit.mutate()}>{submit.isPending?'Salvando…':'Salvar correção'}</Button>
   </fieldset>}
  </div>}
 </SheetContent></Sheet>;
}

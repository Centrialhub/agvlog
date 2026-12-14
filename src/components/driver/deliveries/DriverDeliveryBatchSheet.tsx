import {useEffect,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Link} from 'react-router-dom';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Sheet,SheetContent,SheetHeader,SheetTitle,SheetDescription} from '@/components/ui/sheet';
import DeliveryReceiptScanner from '@/components/driver/DeliveryReceiptScanner';
import {deliveryToday,isValidDeliveryDate} from '@/lib/driver/deliveryDate';
import {confirmReceiptScanQuality,type ReceiptScanResult} from '@/lib/driver/receiptScan';
import type {ReceiptScanQualityPolicy} from '@/lib/driver/receiptQualityPolicy';
import {fiscalSnapshotAsJson,type DriverDeliveryFiscalSnapshot} from '@/lib/driver/driverDeliveryFiscalSnapshot';
import {createDeliverySubmission,enqueueDeliveryImmediately,deliveryErrorMessage,invalidateDeliveryQueries,replayPendingDeliverySubmissions} from '@/lib/driver/driverDeliverySubmission';
import {driverDeliveryOfflineStore} from '@/lib/driver/driverDeliveryOfflineStore';
import {documentStatusLabel,isDocumentTerminal} from '@/lib/status/documentStatus';
import type {DriverStop,StopProduct} from './driverDeliveryEvents';

type Props={tenantId:string;actorId:string;tripId:string;stop:DriverStop;snapshot:DriverDeliveryFiscalSnapshot|undefined;products:StopProduct[];
 qualityPolicy:ReceiptScanQualityPolicy;loading:boolean;error:boolean;disabled:boolean;onRefresh:()=>unknown;onClose:()=>void};

export function DriverDeliveryBatchSheet({tenantId,actorId,tripId,stop,snapshot,products,qualityPolicy,loading,error,disabled,onRefresh,onClose}:Props){
 const client=useQueryClient();
 const [receiver,setReceiver]=useState(''),[date,setDate]=useState(deliveryToday);
 const [scans,setScans]=useState<Record<string,ReceiptScanResult>>({});
 const [active,setActive]=useState<string|null>(null),[busy,setBusy]=useState(false),[issue,setIssue]=useState('');
 const [saved,setSaved]=useState<Record<string,string>>({});
 const attempts=useRef(new Map<string,ReturnType<typeof createDeliverySubmission>>());
 const batchId=useRef(crypto.randomUUID());const nextSequence=useRef(0);const alive=useRef(true);const sending=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const queue=useQuery({queryKey:['driver_invoice_batch_queue',tenantId,actorId,tripId,stop.id],retry:false,refetchInterval:1500,
  queryFn:async()=>{const records=await driverDeliveryOfflineStore.list(tenantId,actorId);return records.filter(row=>row.tripId===tripId&&row.stopId===stop.id);}});
 const observed=useRef(new Set<string>());
 useEffect(()=>{
  if(!queue.data)return;
  const next=new Set(queue.data.map(row=>row.requestId));
  if([...observed.current].some(id=>!next.has(id)))void client.invalidateQueries({queryKey:['driver_delivery_fiscal_snapshot',tenantId,actorId,tripId,stop.id]});
  observed.current=next;
 },[queue.data,client,tenantId,actorId,tripId,stop.id]);
 const documents=(snapshot?.documents??[]).filter(doc=>doc.kind==='nfe');
 const pending=(id:string)=>queue.data?.find(row=>row.details.target_document_id===id);
 const ready=documents.filter(doc=>!isDocumentTerminal(doc.status)&&!saved[doc.document_id]&&!pending(doc.document_id)&&scans[doc.document_id]?.quality.accepted);
 const canSend=!!snapshot&&!loading&&!error&&!disabled&&!queue.isLoading&&!queue.isError&&receiver.trim().length>=2&&isValidDeliveryDate(date)&&ready.length>0;
 const refresh=async()=>{await queue.refetch();await invalidateDeliveryQueries(client);};
 async function send(){
  if(sending.current||!canSend||!snapshot)return;
  sending.current=true;setBusy(true);setIssue('');
  try{
   // Persist each invoice and its own bytes before handing it to the shared replay worker.
   for(const doc of ready){
    if(!alive.current)break;
    const id=doc.document_id;let attempt=attempts.current.get(id);
    if(!attempt){
     attempt=createDeliverySubmission({tenantId,actorId,tripId,stopId:stop.id,expectedStatus:stop.status,eventKey:'entregue',photos:[],signatureDataUrl:null,
      receiptScan:confirmReceiptScanQuality(scans[id]),details:{event_subtype:'entregue',event_label:'ENTREGUE',entry_mode:'all_delivered',target_document_id:id,
       receiver_name:receiver.trim(),receiver_document:null,delivery_date:date,notes:'Entrega concluída',latitude:null,longitude:null,accuracy_m:null,
       invoice_batch_version:1,invoice_batch_id:batchId.current,invoice_batch_sequence:nextSequence.current++,
       fiscal_snapshot:fiscalSnapshotAsJson(snapshot),fiscal_document_links:products.map(item=>({allocation_item_id:item.id,fiscal_document_id:item.fiscalDocumentId??item.sku,
        attempt_id:item.attemptId??null,document_status:item.documentStatus,allocated_quantity:item.qty}))}});
     attempts.current.set(id,attempt);
    }
    const result=await enqueueDeliveryImmediately(attempt,()=>{
     void client.invalidateQueries({queryKey:['driver_delivery_fiscal_snapshot',tenantId,actorId,tripId,stop.id]});
     void client.invalidateQueries({queryKey:['driver_delivery_stops',tenantId]});
     if(alive.current)void queue.refetch();
    });
    if(result.queued&&alive.current)setSaved(previous=>({...previous,[id]:result.request_id}));
   }
   if(alive.current)await queue.refetch();
   // Same durable outbox, same idempotency ids; uploads continue outside this sheet.
   void client.invalidateQueries({queryKey:['driver_delivery_outbox_replay',tenantId,actorId]});
  }catch(cause){if(alive.current)setIssue(deliveryErrorMessage(cause));}
  finally{sending.current=false;if(alive.current)setBusy(false);}
 }
 async function retry(){
  if(sending.current)return;sending.current=true;setBusy(true);setIssue('');
  try{await replayPendingDeliverySubmissions(tenantId,actorId,undefined,{retryUploadFailures:true,retryTimedOut:true});if(alive.current)await refresh();}
  catch(cause){if(alive.current)setIssue(deliveryErrorMessage(cause));}
  finally{sending.current=false;if(alive.current)setBusy(false);}
 }
 function close(){
  if(busy)return;
  if(Object.keys(scans).some(id=>!saved[id]&&!pending(id)&&!isDocumentTerminal(documents.find(doc=>doc.document_id===id)?.status))
   &&!window.confirm('Há fotos que ainda não foram enviadas. Deseja sair e descartar somente essas fotos?'))return;
  onClose();
 }
 return <Sheet open onOpenChange={open=>{if(!open)close();}}><SheetContent side="bottom" className="max-h-[94vh] overflow-y-auto rounded-t-2xl">
  <SheetHeader><SheetTitle>Baixas por nota fiscal</SheetTitle><SheetDescription>{stop.clients?.company_name||stop.destination||'Entrega'} — cada nota terá seu próprio canhoto.</SheetDescription></SheetHeader>
  <div className="space-y-4 py-4">
   <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="batch-receiver">Recebedor *</Label><Input id="batch-receiver" maxLength={120} value={receiver} onChange={event=>setReceiver(event.target.value)} disabled={busy}/></div>
    <div><Label htmlFor="batch-date">Data da entrega *</Label><Input id="batch-date" type="date" max={deliveryToday()} value={date} onChange={event=>setDate(event.target.value)} disabled={busy}/></div></div>
   <p className="text-xs text-muted-foreground">Informe recebedor e data uma vez. Fotografe o canhoto de cada nota e envie as que estiverem prontas. Notas sem foto continuam pendentes.</p>
   {loading&&<p role="status">Carregando notas e preparando a câmera…</p>}
   {(error||queue.isError)&&<div role="alert"><p>Não foi possível conferir os dados desta entrega.</p><Button variant="outline" onClick={()=>{void onRefresh();void queue.refetch();}}>Tentar novamente</Button></div>}
   {documents.map(doc=>{
    const id=doc.document_id,header=stop.dispatch_stop_documents.find(link=>link.fiscal_documents?.id===id)?.fiscal_documents;
    const record=pending(id),terminal=isDocumentTerminal(doc.status),locked=!!record||!!saved[id]||attempts.current.has(id);
    const status=terminal?documentStatusLabel(doc.status):record?.state==='needs_attention'?'Tentar novamente':locked?'Enviando — aguardando confirmação':scans[id]?.quality.accepted?'Foto pronta':scans[id]?'Refazer foto':'Sem foto — pendente';
    return <section key={id} className="rounded-lg border bg-card p-3 space-y-2" aria-label={`Nota ${header?.invoice_number??id.slice(0,8)}`}>
     <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">NF {header?.invoice_number??products.find(item=>item.fiscalDocumentId===id)?.invoiceNumber??id.slice(0,8)}</p><span role="status" className={terminal?'text-sm text-green-700':'text-sm text-muted-foreground'}>{status}</span></div>
     <p className="text-xs text-muted-foreground break-words">{header?.remitter||'Fornecedor não informado'}{header?.remitter_cnpj?` · ${header.remitter_cnpj}`:''}</p>
     {!terminal&&!locked&&<Button variant="outline" disabled={busy||loading||error||disabled} onClick={()=>setActive(active===id?null:id)}>{scans[id]?'Conferir / trocar foto':'Tirar foto desta nota'}</Button>}
     {!terminal&&!locked&&active===id&&<DeliveryReceiptScanner required value={scans[id]??null} qualityPolicy={qualityPolicy} onChange={value=>setScans(previous=>{const next={...previous};if(value)next[id]=value;else delete next[id];return next;})} onError={setIssue}/>}
     {record?.state==='needs_attention'&&<div role="alert" className="space-y-2"><p className="text-sm">{record.attention?.message||'O envio precisa de conferência.'} A foto está preservada neste aparelho.</p><Button variant="outline" disabled={busy} onClick={()=>void retry()}>Tentar novamente</Button><Link className="ml-3 underline text-sm" to="/driver/sync">Conferir envio</Link></div>}
    </section>;
   })}
   {issue&&<p role="alert" className="text-sm text-destructive">{issue}</p>}
   <Button className="w-full" disabled={!canSend||busy} onClick={()=>void send()}>{busy?'Salvando baixas…':`Enviar baixas (${ready.length})`}</Button>
   <p className="text-xs text-muted-foreground">Cada baixa só aparece como confirmada após a resposta do servidor. Os envios salvos continuam automaticamente, mesmo ao fechar esta tela. Não limpe os dados do aplicativo.</p>
   <Button variant="outline" className="w-full" disabled={busy} onClick={close}>Voltar às entregas</Button>
  </div>
 </SheetContent></Sheet>;
}

// Supplementary-photo authorization and replay are covered independently; these fixtures isolate the existing trip/metadata writers.
vi.mock('@/components/driver/LoadPhotoSupplements',()=>({LoadPhotoSupplements:()=>null}));
import {fillDriverDeliveryProof as fillProof} from './helpers/driverDeliveryForm';
import {registerDriverNoteSelectionContract} from './helpers/driverNoteSelectionContract';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import DriverDeliveries from '@/pages/driver/DriverDeliveries';

const mocks=vi.hoisted(() => ({
  tenant:'tenant',actor:'driver-user',stopRead:vi.fn(),realSheets:false,
  stops:[] as Record<string,unknown>[], status:'in_transit', started:true, pending:false, readError:false,online:true,
  liveDriver:true,liveTrip:true,snapshot:null as Record<string,unknown>|null,
  driverRecord:{id:'driver',name:'Motorista QA',user_id:'driver-user'},
  tripRecord:{id:'trip',status:'in_transit',actual_start_at:'2026-08-29T10:00:00Z' as string|null,loads:{load_number:'1012'}},
  submit:vi.fn(),create:vi.fn(),toast:vi.fn(),navigate:vi.fn(),params:vi.fn(),invalidate:vi.fn(),eq:vi.fn(),rpc:vi.fn(),
  arrival:vi.fn(),location:vi.fn(),qualityPolicy:vi.fn(),snapshotPut:vi.fn(),
  offlineCommands:[] as Record<string,unknown>[],
  selectedTrip:null as string|null,
  documents:[] as Record<string,unknown>[],items:[] as Record<string,unknown>[],
  catalog:[] as Array<{id:string;label:string;enabled:boolean}>,
  occurrenceEvents:[] as Record<string,unknown>[],
}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:mocks.tenant}})}));
vi.mock('@/hooks/useDriverEventCatalog',()=>({useDriverEventCatalog:()=>({data:mocks.catalog,isError:false})}));
vi.mock('@/hooks/useDriverOperationalEventHistory',()=>({useDriverOperationalEventHistory:()=>({data:{items:mocks.occurrenceEvents},hasNextPage:false,isFetching:false,isError:false,fetchNextPage:vi.fn()})}));
vi.mock('@/hooks/useDriverLoadHistory',()=>({useDriverLoadHistory:()=>({data:{items:[]},isLoading:false,isError:false})}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:mocks.actor}})}));
vi.mock('@/hooks/useOnlineStatus',()=>({useOnlineStatus:()=>mocks.online}));
vi.mock('@/hooks/useDriverOperationalOffline',()=>({useDriverOperationalOffline:()=>({
  submit:mocks.arrival,commands:mocks.offlineCommands,pending:mocks.offlineCommands.length,syncing:false,online:mocks.online,
  recover:vi.fn(),
})}));
vi.mock('@/hooks/useCurrentDriver',()=>({
  useCurrentDriver:()=>({data:mocks.liveDriver?mocks.driverRecord:null,
    error:mocks.liveDriver?null:new Error('Falha de rede'),isLoading:false,refetch:vi.fn()}),
  useActiveTrip:()=>{mocks.tripRecord.status=mocks.status;mocks.tripRecord.actual_start_at=mocks.started?'2026-08-29T10:00:00Z':null;
    return {data:mocks.liveTrip?mocks.tripRecord:null,error:mocks.liveTrip?null:new Error('Falha de rede'),isLoading:false,refetch:vi.fn()};},
}));
vi.mock('@/lib/driver/driverOperationalOffline',()=>({driverOperationalSnapshotStore:{
  read:vi.fn(async()=>mocks.snapshot),readLatest:vi.fn(async()=>mocks.snapshot),put:mocks.snapshotPut,remove:vi.fn(),
}}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:mocks.toast})}));
vi.mock('react-router-dom',()=>({useNavigate:()=>mocks.navigate,
  useSearchParams:()=>[new URLSearchParams(mocks.selectedTrip?{trip:mocks.selectedTrip}:{}),mocks.params]}));
vi.mock('@/lib/driver/driverDeliverySubmission',async importOriginal=>({
  ...await importOriginal<typeof import('@/lib/driver/driverDeliverySubmission')>(),
  createDeliverySubmission:mocks.create,invalidateDeliveryQueries:mocks.invalidate,
  replayPendingDeliverySubmissions:vi.fn().mockResolvedValue({confirmed:0,cleaned:0,rejected:0,pending:0,pendingStopIds:[]}),
}));
vi.mock('@/lib/driver/receiptQualityPolicy',async importOriginal=>({
  ...await importOriginal<typeof import('@/lib/driver/receiptQualityPolicy')>(),
  resolveReceiptScanQualityPolicy:mocks.qualityPolicy,
}));
vi.mock('@/lib/driverLocation',()=>({getCurrentDriverLocation:mocks.location}));
vi.mock('@/components/driver/SignaturePad',()=>({default:({onChange}:{onChange:(value:string)=>void})=>
  <button onClick={()=>onChange('data:image/png;base64,AA==')}>Assinar teste</button>}));
vi.mock('@/components/driver/DeliveryReceiptScanner',()=>({default:({onChange}:{onChange:(value:unknown)=>void})=>
  <button onClick={()=>onChange({original:new File([new Uint8Array(16)],'original.png',{type:'image/png'}),
    processed:new File([new Uint8Array(16)],'scan.jpg',{type:'image/jpeg'}),capturedAt:'2026-09-10T10:00:00.000Z',
    scanMode:'document_scan',crop:{left:0.02,top:0.02,right:0.98,bottom:0.98},quality:{accepted:true,requiresConfirmation:true,warnings:['Confira a nitidez.']}})}>
    Digitalizar canhoto teste
  </button>}));
vi.mock('@/components/ui/sheet',async importOriginal=>{
  const actual=await importOriginal<typeof import('@/components/ui/sheet')>();
  return {
  Sheet:({open,children,...props}:React.ComponentProps<typeof actual.Sheet>)=>mocks.realSheets?<actual.Sheet open={open} {...props}>{children}</actual.Sheet>:open?<section>{children}</section>:null,
  SheetContent:({children,...props}:React.ComponentProps<typeof actual.SheetContent>)=>mocks.realSheets?<actual.SheetContent {...props}>{children}</actual.SheetContent>:<div>{children}</div>,
  SheetHeader:({children}:{children:ReactNode})=>mocks.realSheets?<actual.SheetHeader>{children}</actual.SheetHeader>:<header>{children}</header>,
  SheetTitle:({children}:{children:ReactNode})=>mocks.realSheets?<actual.SheetTitle>{children}</actual.SheetTitle>:<h2>{children}</h2>,
  SheetDescription:({children}:{children:ReactNode})=>mocks.realSheets?<actual.SheetDescription>{children}</actual.SheetDescription>:<p>{children}</p>,
};});
vi.mock('@/integrations/supabase/client',()=>({supabase:{
  rpc:mocks.rpc,
  from:(table:string)=>{
    const query={select:()=>query,eq:(...args:unknown[])=>{mocks.eq(table,...args);return query;},in:()=>query,order:()=>query,maybeSingle:()=>query,abortSignal:()=>query,
      then:(resolve:(value:unknown)=>unknown)=>table==='dispatch_stops'?mocks.stopRead().then(resolve):mocks.pending?new Promise(()=>undefined):Promise.resolve({
        data:table==='dispatch_stop_documents'?mocks.documents:table==='load_items'?mocks.items:table==='dispatch_stops'?mocks.stops:table==='dispatch_trips'?{id:'trip-selected',status:'completed',driver_id:'driver',tenant_id:'tenant',
          actual_start_at:'2026-08-29T10:00:00Z',dispatch_trip_loads:[],vehicles:null}:[],error:mocks.readError?{message:'Falha de rede'}:null,
      }).then(resolve)};
    return query;
  },
  channel:()=>{const channel={on:()=>channel,subscribe:()=>channel};return channel;},removeChannel:vi.fn(),
}}));
let client:QueryClient;
beforeEach(()=>{
  mocks.catalog=[];
  mocks.occurrenceEvents=[];
  vi.clearAllMocks();mocks.realSheets=false;mocks.tenant='tenant';mocks.actor='driver-user'; mocks.status='in_transit';mocks.started=true;mocks.pending=false;mocks.readError=false;mocks.selectedTrip=null;
  mocks.online=true;mocks.liveDriver=true;mocks.liveTrip=true;mocks.snapshot=null;
  mocks.documents=[{fiscal_document_id:'invoice',fiscal_documents:{status:'in_transit'}}];mocks.items=[];mocks.offlineCommands=[];
  mocks.stops=[{id:'stop',tenant_id:'tenant',dispatch_trip_id:'trip',status:'arrived',destination:'Rua QA',actual_arrival_at:'2026-08-29T12:00:00Z',actual_departure_at:null,
    planned_arrival_at:null,dispatch_stop_documents:[],clients:{company_name:'Cliente QA'}}];
  mocks.stopRead.mockImplementation(async()=>mocks.pending?new Promise(()=>undefined):({data:structuredClone(mocks.stops),error:mocks.readError?{message:'Falha de rede'}:null}));
  mocks.submit.mockResolvedValue({event_id:'event',operational_event_id:'occurrence',replayed:false});
  mocks.arrival.mockResolvedValue({queued:false});
  mocks.location.mockResolvedValue({latitude:-23.55052,longitude:-46.633308,accuracyM:8});
  mocks.qualityPolicy.mockResolvedValue({source:'baseline',policy_id:null,version:1,tenant_id:'tenant',client_id:null,
    thresholds:{min_source_pixels:2_000_000,min_processed_short_side:900,min_brightness_reject:38,min_brightness_warn:58,
      max_brightness_reject:248,max_glare_warn:.08,min_contrast_reject:8,min_contrast_warn:16,min_sharpness_reject:2,
      min_sharpness_warn:3.5,edge_cut_action:'warn'},resolved_at:'2026-09-10T10:00:00.000Z'});
  mocks.snapshotPut.mockImplementation(async(value)=>{mocks.snapshot=value;});
  mocks.rpc.mockImplementation((name:string)=>{
    if(name==='get_driver_delivery_fiscal_snapshot_v1'){
      const result={data:{version:1,tenant_id:'tenant',actor_id:'driver-user',trip_id:'trip',stop_id:'stop',
        captured_at:'2026-09-10T10:00:00.000Z',revision:'a'.repeat(32),documents:mocks.documents.map(link=>({
          kind:'nfe',document_id:link.fiscal_document_id,allocation_id:null,load_id:'load',attempt_id:null,
          status:(link.fiscal_documents as {status:string})?.status??'in_transit',
        }))},error:mocks.readError?{message:'Falha de rede'}:null};
      return {then:(resolve:(value:typeof result)=>unknown)=>Promise.resolve(result).then(resolve)};
    }
    if(name!=='get_driver_delivery_items')throw new Error('Unexpected RPC '+name);
    const result={data:{tenant_id:'tenant',actor_id:'driver-user',trip_id:'trip',stop_id:'stop',items:mocks.items.map(item=>({...item,
      attempt_id:null,is_historical:false,document_status:(mocks.documents.find(doc=>doc.fiscal_document_id===item.fiscal_document_id)?.fiscal_documents as {status:string})?.status}))},
      error:mocks.readError?{message:'Falha de rede'}:null};
    return {abortSignal:async()=>result,then:(resolve:(value:typeof result)=>unknown)=>Promise.resolve(result).then(resolve)};
  });
  mocks.create.mockReturnValue({submit:mocks.submit,enqueue:mocks.submit,dispatched:true,canRevise:false}); mocks.invalidate.mockResolvedValue(undefined);
  vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:vi.fn(()=> 'blob:test'),revokeObjectURL:vi.fn()}));
  client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
});
afterEach(()=>{cleanup();client.clear();});
registerDriverNoteSelectionContract({mocks,openDelivery,fillProof});
function renderPage(){return render(<QueryClientProvider client={client}><DriverDeliveries/></QueryClientProvider>);}
async function openDelivery(){
  renderPage(); fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));
  fireEvent.click(screen.getByRole('button',{name:'TudoEntregue'}));
}
async function openEvent(label:string){
  renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));
  fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));fireEvent.click(screen.getByRole('button',{name:label}));
}


describe('driver deliveries rendered frontend',()=>{
  it('shows acknowledged pending-receipt notes under Com ocorrência instead of asking for the same delivery again',async()=>{
    mocks.stops[0].status='pending';
    mocks.stops[0].dispatch_stop_documents=['one','two'].map(id=>({fiscal_documents:{id,invoice_number:id,reference_number:null}}));
    mocks.occurrenceEvents=['one','two'].map(id=>({id,tenant_id:'tenant',driver_id:'driver',dispatch_trip_id:'trip',dispatch_stop_id:'stop',
      event_type:'outros',report_details:{event_subtype:'canhoto_pendente',target_document_id:id}}));
    renderPage();
    await waitFor(()=>expect(screen.getByRole('tab',{name:'Com ocorrência (1)'})).toBeInTheDocument());
    expect(screen.getByRole('tab',{name:'Em Rota (0)'})).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:/Cliente QA/})).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole('tab',{name:'Com ocorrência (1)'}),{button:0,ctrlKey:false});
    expect(await screen.findByRole('button',{name:/Cliente QA/})).toHaveTextContent('Canhoto pendente — registrado');
    expect(screen.getByRole('tab',{name:'Concluídas (0)'})).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('pauses whole-trip refresh while filling a delivery but keeps its exact fiscal read available',async()=>{
    await openDelivery();
    const activeKey=['driver_delivery_fiscal_snapshot','tenant','driver-user','trip','stop'];
    await waitFor(()=>expect(client.getQueryData(activeKey)).toBeDefined());
    mocks.rpc.mockClear();
    await act(async()=>{await Promise.all([
      client.invalidateQueries({queryKey:['driver_delivery_items_snapshot']}),
      client.invalidateQueries({queryKey:['driver_delivery_fiscal_snapshots']}),
    ]);});
    expect(mocks.rpc).not.toHaveBeenCalled();
    await act(async()=>{await client.refetchQueries({queryKey:activeKey,exact:true});});
    expect(mocks.rpc).toHaveBeenCalledWith('get_driver_delivery_fiscal_snapshot_v1',expect.objectContaining({_stop_id:'stop'}));
    await waitFor(()=>expect(client.getQueryData(['driver_delivery_fiscal_snapshots','tenant','driver-user','trip','stop'])).toMatchObject({stop:{stop_id:'stop',tenant_id:'tenant'}}));
  });
  it('requests redelivery from a completed trip and a returned invoice without a new delivery outcome',async()=>{
    mocks.status='completed';mocks.stops=[{...mocks.stops[0],status:'returned'}];
    mocks.documents=mocks.documents.map(doc=>({...doc,fiscal_documents:{...(doc.fiscal_documents as object),status:'returned'}}));
    renderPage();fireEvent.keyDown(await screen.findByRole('tab',{name:/Concluídas/}),{key:'Enter'});
    fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));
    fireEvent.click(screen.getByRole('button',{name:'Lançar evento'}));fireEvent.click(screen.getByRole('button',{name:'SOLICITAR REENTREGA'}));
    const doc=await screen.findByLabelText('Nota fiscal deste evento *');
    await waitFor(()=>expect((doc as HTMLSelectElement).value).not.toBe(''));
    fireEvent.change(screen.getByLabelText('Observações'),{target:{value:'Cliente pediu nova tentativa amanhã'}});
    const button=screen.getByRole('button',{name:'Lançar evento'});await waitFor(()=>expect(button).toBeEnabled());fireEvent.click(button);
    await waitFor(()=>expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({eventKey:'outros',
      details:expect.objectContaining({event_subtype:'solicitar_reentrega',target_document_id:(doc as HTMLSelectElement).value})})));
  });
  it('shows an administrator event in the driver catalog with its own label and document',async()=>{
    mocks.catalog=[{id:'c0000000-0000-4000-8000-000000000001',label:'Aguardando descarga',enabled:true}];
    await openEvent('Aguardando descarga');
    expect(await screen.findByLabelText('Nota fiscal deste evento *')).toBeInTheDocument();
    expect(screen.getByText('Aguardando descarga')).toBeInTheDocument();
    mocks.catalog=[];
  });
  it('associates boleto fields with their visible labels',async()=>{
    await openEvent('ATUALIZAR BOLETO');
    for(const label of ['Novo vencimento sugerido','Detalhe / motivo']){
      const control=screen.getByLabelText(label),labelElement=screen.getByText(label,{selector:'label'});
      expect(control.id).not.toBe('');expect(labelElement).toHaveAttribute('for',control.id);
    }
  });
  it('names discount controls and exposes their selected state',async()=>{
    await openEvent('SOLICITAR DESCONTO');
    expect(screen.getByRole('group',{name:'Tipo do desconto'})).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Desconto em porcentagem'})).toHaveAttribute('aria-pressed','true');
    expect(screen.getByRole('button',{name:'Desconto em reais'})).toHaveAttribute('aria-pressed','false');
    for(const label of ['Valor do desconto','Justificativa do desconto']){
      const control=screen.getByLabelText(label),labelElement=screen.getByText(label,{selector:'label'});
      expect(control.id).not.toBe('');expect(labelElement).toHaveAttribute('for',control.id);
    }
    expect(screen.getByLabelText('Capturar foto da entrega')).toHaveAttribute('type','file');
    expect(screen.getByLabelText('Selecionar fotos da entrega')).toHaveAttribute('type','file');
  });
  it.each(['delivered','partial_delivery','returned','refused','failed','cancelled','not_delivered'])('excludes %s note items from a total return while preserving the remaining quantities',async(status)=>{
    mocks.documents=[{fiscal_document_id:'completed-doc',fiscal_documents:{status}},{fiscal_document_id:'pending-doc',fiscal_documents:{status:'in_transit'}}];
    mocks.items=[{id:'completed-item',item_description:'Item já concluído',quantity:2,fiscal_document_id:'completed-doc'},
      {id:'pending-item',item_description:'Item restante',quantity:3,fiscal_document_id:'pending-doc'}];
    renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    fireEvent.click(screen.getByRole('button',{name:'DEVOLUÇÃO TOTAL'}));await screen.findByText('Item restante');
    expect(screen.queryByText('Item já concluído')).not.toBeInTheDocument();expect(screen.getByText(/Notas já concluídas foram preservadas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Marcar tudo'}));fireEvent.change(screen.getByLabelText('Motivo da devolução'),{target:{value:'Retorno conferido'}});
    fireEvent.change(screen.getByLabelText('Capturar foto da entrega'),{target:{files:[new File([new Uint8Array(16)],'recusa.jpg',{type:'image/jpeg'})]}});
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));await screen.findByRole('button',{name:'Ver evento enviado à operação'});
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({eventKey:'devolucao_total',details:expect.objectContaining({returned_items:{'pending-item':3}})}));
  });
  it('shows loading rather than an empty active-trip state while stops load',()=>{
    mocks.pending=true;renderPage();expect(screen.getByRole('status')).toHaveTextContent('Carregando entregas');
    expect(screen.queryByText('Nenhuma viagem ativa')).not.toBeInTheDocument();
  });
  it('shows plain PostgREST errors and retries the reads',async()=>{
    mocks.readError=true;renderPage();expect(await screen.findByRole('alert')).toHaveTextContent('Falha de rede');
    mocks.readError=false;fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));
    expect(await screen.findByRole('button',{name:/Cliente QA/})).toBeInTheDocument();
  });
  it('prefetches allocation-specific items for every stop into the operational snapshot',async()=>{
    mocks.documents=[{fiscal_document_id:'invoice',fiscal_documents:{status:'in_transit'}}];
    mocks.items=[{id:'item',item_description:'Produto',quantity:2,fiscal_document_id:'invoice'}];
    renderPage();await screen.findByRole('button',{name:/Cliente QA/});
    await waitFor(()=>expect(mocks.snapshotPut).toHaveBeenCalledWith(expect.objectContaining({tenantId:'tenant',actorId:'driver-user',
      tripId:'trip',deliveryItemsByStop:{stop:[expect.objectContaining({id:'item',fiscalDocumentId:'invoice',qty:2})]}})));
  });
  it('confirms receipt legibility with the single delivery action and keeps optional controls collapsed',async()=>{
    await openDelivery();await fillProof();
    const optional=screen.getByText('Documento e observações (opcional)').closest('details');
    const extras=screen.getByText('Adicionar outras fotos (opcional)').closest('details');
    expect(optional).not.toHaveAttribute('open');expect(extras).not.toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button',{name:'Confirmar entrega'}));
    await waitFor(()=>expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({receiptScan:expect.objectContaining({qualityConfirmed:true,quality:expect.objectContaining({requiresConfirmation:true})})})));
  });
  it('still requires a started trip before submission',async()=>{
    mocks.started=false;await openDelivery();await fillProof();expect(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/})).toBeDisabled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('permits receiver-only delivery from the event catalog without arrival, GPS or image',async()=>{
    mocks.stops[0].actual_arrival_at=null;await openEvent('ENTREGUE');
    await waitFor(()=>expect((screen.getByLabelText('Nota fiscal desta baixa *') as HTMLSelectElement).value).toBe('invoice'));
    fireEvent.change(screen.getByLabelText(/Recebedor/),{target:{value:'Recebedor QA'}});
    const confirm=screen.getByRole('button',{name:'Confirmar entrega'});await waitFor(()=>expect(confirm).toBeEnabled());fireEvent.click(confirm);
    await waitFor(()=>expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({photos:[],receiptScan:null,details:expect.objectContaining({receiver_name:'Recebedor QA',latitude:null,longitude:null,accuracy_m:null})})));
  });
  it('routes manual arrival without requesting GPS and refreshes the trip',async()=>{
    mocks.stops[0]={...mocks.stops[0],status:'pending',actual_arrival_at:null};
    renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    fireEvent.click(screen.getByRole('button',{name:'CHEGADA NO CLIENTE'}));
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await waitFor(()=>expect(mocks.arrival).toHaveBeenCalledWith(expect.objectContaining({kind:'arrival',aggregateId:'trip',
      payload:expect.objectContaining({trip_id:'trip',stop_id:'stop',latitude:null,longitude:null,accuracy_m:null})})));
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.invalidate).toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith({title:'Chegada registrada'});
  });
  it('submits one snapshot, pins its trip and links to the actual operation event',async()=>{
    await openDelivery();expect(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/})).toBeDisabled();await fillProof();
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    expect(await screen.findByRole('button',{name:'Ver evento enviado à operação'})).toBeInTheDocument();
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({tripId:'trip',stopId:'stop',eventKey:'entregue',expectedStatus:'arrived',signatureDataUrl:null,
      details:expect.objectContaining({latitude:null,longitude:null,accuracy_m:null})}));
    expect(mocks.params).toHaveBeenCalledWith({trip:'trip'},{replace:true});
    expect(mocks.invalidate).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Ver evento enviado à operação'}));
    expect(mocks.navigate).toHaveBeenCalledWith('/driver/events/occurrence');
  });
  it('releases a durably queued stop without claiming server confirmation',async()=>{
    mocks.submit.mockResolvedValueOnce({queued:true,request_id:'10000000-0000-4000-8000-000000000001',stop_id:'stop',event_key:'entregue',needs_attention:false,attention_code:null});
    await openDelivery();await fillProof();fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    expect(await screen.findByText(/1 registro salvo neste aparelho aguardando sincronização/)).toBeInTheDocument();
    expect(screen.getByText('Sincronização pendente')).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Ver evento enviado à operação'})).not.toBeInTheDocument();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({title:'Registro salvo com segurança'}));
  });
  it('keeps a fiscal allocation conflict open for review and never acknowledges the delivery',async()=>{
    mocks.submit.mockResolvedValueOnce({queued:true,request_id:'10000000-0000-4000-8000-000000000001',stop_id:'stop',
      event_key:'entregue',needs_attention:true,attention_code:'delivery_fiscal_snapshot_changed'});
    await openDelivery();await fillProof();fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await waitFor(()=>expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({title:'Envio requer conferência',variant:'destructive'})));
    expect(screen.getByLabelText(/Recebedor/)).toHaveValue('Recebedor QA');
    expect(screen.queryByRole('button',{name:'Ver evento enviado à operação'})).not.toBeInTheDocument();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it('freezes the submitted snapshot on a lost response and retries the same attempt',async()=>{
    mocks.submit.mockRejectedValueOnce({message:'Resposta perdida'});
    await openDelivery();await fillProof();fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    const retry=await screen.findByRole('button',{name:'Tentar novamente o mesmo envio'});
    await waitFor(()=>expect(retry).toBeEnabled());
    expect(screen.getByLabelText(/Recebedor/)).toBeDisabled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({description:'Resposta perdida'}));
    fireEvent.click(retry);await screen.findByRole('button',{name:'Ver evento enviado à operação'});
    expect(mocks.create).toHaveBeenCalledTimes(1);expect(mocks.submit).toHaveBeenCalledTimes(2);
  });
  it('labels a refused stop honestly instead of OK and never fabricates times',async()=>{
    mocks.stops[0].status='refused';renderPage();expect(await screen.findByText('Recusada')).toBeInTheDocument();
    expect(screen.queryByText('OK')).not.toBeInTheDocument();
    expect(screen.queryByText(/Operação CD/)).not.toBeInTheDocument();
  });
  it('keeps form values editable after a confirmed rejection and creates a fresh corrected attempt',async()=>{
    mocks.create.mockReturnValue({submit:mocks.submit,enqueue:mocks.submit,dispatched:true,canRevise:true});
    mocks.submit.mockRejectedValueOnce({code:'23514',message:'Corrija os dados da entrega'});
    await openDelivery();await fillProof();fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await waitFor(()=>expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({description:'Corrija os dados da entrega'})));
    expect(screen.getByLabelText(/Recebedor/)).toBeEnabled();
    expect(screen.getByLabelText(/Recebedor/)).toHaveValue('Recebedor QA');
    fireEvent.change(screen.getByLabelText(/Recebedor/),{target:{value:'Recebedor corrigido'}});
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await screen.findByRole('button',{name:'Ver evento enviado à operação'});
    expect(mocks.create).toHaveBeenCalledTimes(2);
    expect(mocks.create.mock.calls[1][0].details.receiver_name).toBe('Recebedor corrigido');
  });
  it('refreshes a rejected stop and uses its latest status without discarding proof fields',async()=>{
    mocks.create.mockReturnValue({submit:mocks.submit,enqueue:mocks.submit,dispatched:true,canRevise:true});
    mocks.submit.mockImplementationOnce(async()=>{
      mocks.stops=[{...mocks.stops[0],status:'servicing'}];
      throw {code:'40001',message:'Parada alterada durante o envio'};
    });
    mocks.invalidate.mockImplementationOnce(async()=>{await client.invalidateQueries({queryKey:['driver_delivery_stops']});});
    await openDelivery();await fillProof();fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await waitFor(()=>expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({description:'Parada alterada durante o envio'})));
    expect(screen.getByLabelText(/Recebedor/)).toHaveValue('Recebedor QA');
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await screen.findByRole('button',{name:'Ver evento enviado à operação'});
    expect(mocks.create.mock.calls[1][0].expectedStatus).toBe('servicing');
    expect(mocks.create.mock.calls[1][0].receiptScan).toMatchObject({quality:{accepted:true}});
  });
  it('blocks a new attempt if the refreshed stop is already terminal but preserves the draft',async()=>{
    mocks.create.mockReturnValue({submit:mocks.submit,enqueue:mocks.submit,dispatched:true,canRevise:true});
    mocks.submit.mockImplementationOnce(async()=>{
      mocks.stops=[{...mocks.stops[0],status:'delivered'}];
      throw {code:'40001',message:'Parada concluída em outra sessão'};
    });
    mocks.invalidate.mockImplementationOnce(async()=>{await client.invalidateQueries({queryKey:['driver_delivery_stops']});});
    await openDelivery();await fillProof();fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    expect(await screen.findByText('A parada foi encerrada ou reatribuída. Os campos preenchidos foram preservados.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Recebedor/)).toHaveValue('Recebedor QA');
    expect(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/})).toBeDisabled();
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });
  it('honors the explicit completed trip and scopes reads to driver and tenant',async()=>{
    mocks.selectedTrip='trip-selected';mocks.stops[0].dispatch_trip_id='trip-selected';renderPage();await screen.findByRole('button',{name:/Cliente QA/});
    expect(mocks.eq).toHaveBeenCalledWith('dispatch_trips','id','trip-selected');
    expect(mocks.eq).toHaveBeenCalledWith('dispatch_trips','driver_id','driver');
    expect(mocks.eq).toHaveBeenCalledWith('dispatch_trips','tenant_id','tenant');
    expect(mocks.eq).toHaveBeenCalledWith('dispatch_stops','dispatch_trip_id','trip-selected');
  });
  it('reopens an authenticated delivery offline from the actor-scoped snapshot and freezes fiscal links in the draft',async()=>{
    mocks.online=false;mocks.liveDriver=false;mocks.liveTrip=false;mocks.stops=[];
    mocks.snapshot={version:1,tenantId:'tenant',actorId:'driver-user',tripId:'trip',cachedAt:'2026-09-10T12:00:00Z',
      trip:{id:'trip',status:'in_transit',actualStartAt:'2026-08-29T10:00:00Z',actualEndAt:null,
        driver:{id:'driver',name:'Motorista QA'},vehicle:null},
      loads:[{id:'load',loadNumber:'1012',status:'in_transit',origin:'Origem',destination:'Destino',volumeCount:null,palletCount:null,weightKg:null}],
      stops:[{id:'stop',order:1,status:'arrived',destination:'Rua QA',latitude:-23.55,longitude:-46.63,notes:null,
        client:{id:'client',name:'Cliente QA'},actualArrivalAt:'2026-08-29T12:00:00Z',actualDepartureAt:null}],
      documents:[{id:'invoice',loadId:'load',kind:'nfse',referenceNumber:'NFS-77'}],
      deliveryFiscalSnapshotsByStop:{stop:{version:1,tenant_id:'tenant',actor_id:'driver-user',trip_id:'trip',stop_id:'stop',
        captured_at:'2026-09-10T10:00:00.000Z',revision:'b'.repeat(32),documents:[{kind:'nfse',document_id:'invoice',
          allocation_id:null,load_id:'load',attempt_id:null,status:'issued'}]}},
      deliveryItemsByStop:{stop:[{id:'item',fiscalDocumentId:'invoice',attemptId:'attempt',isHistorical:false,
        sku:'invoice',name:'Serviço',qty:2,unit:'UN',price:0,documentStatus:'in_transit'}]},
      instructions:[],checklist:{pre:{id:null,boundaryId:null,checkedItems:[]},post:{id:null,boundaryId:null,checkedItems:[]}},
      journey:{events:[],lastStartId:null,lastEndId:null},cargo:null};
    await openDelivery();await fillProof();
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await screen.findByRole('button',{name:'Ver evento enviado à operação'});
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({tenantId:'tenant',actorId:'driver-user',tripId:'trip',stopId:'stop',
      details:expect.objectContaining({fiscal_document_links:[{allocation_item_id:'item',fiscal_document_id:'invoice',
        attempt_id:'attempt',document_status:'in_transit',allocated_quantity:2}],fiscal_snapshot:expect.objectContaining({
          revision:'b'.repeat(32),documents:[expect.objectContaining({kind:'nfse',document_id:'invoice'})]})})}));
  });
  it('uses an offline queued arrival to unlock the same stop delivery after navigation',async()=>{
    mocks.online=false;mocks.liveDriver=false;mocks.liveTrip=false;mocks.stops=[];
    mocks.offlineCommands=[{kind:'arrival',aggregateId:'trip',createdAt:'2026-09-10T12:01:00Z',
      payload:{trip_id:'trip',stop_id:'stop',latitude:-23.55,longitude:-46.63,accuracy_m:8}}];
    mocks.snapshot={version:1,tenantId:'tenant',actorId:'driver-user',tripId:'trip',cachedAt:'2026-09-10T12:00:00Z',
      trip:{id:'trip',status:'in_transit',actualStartAt:'2026-08-29T10:00:00Z',actualEndAt:null,
        driver:{id:'driver',name:'Motorista QA'},vehicle:null},
      loads:[{id:'load',loadNumber:'1012',status:'in_transit',origin:'Origem',destination:'Destino',volumeCount:null,palletCount:null,weightKg:null}],
      stops:[{id:'stop',order:1,status:'pending',destination:'Rua QA',latitude:-23.55,longitude:-46.63,notes:null,
        client:{id:'client',name:'Cliente QA'},actualArrivalAt:null,actualDepartureAt:null}],
      documents:[{id:'invoice',loadId:'load',kind:'nfse',referenceNumber:'NFS-77'}],
      deliveryFiscalSnapshotsByStop:{stop:{version:1,tenant_id:'tenant',actor_id:'driver-user',trip_id:'trip',stop_id:'stop',
        captured_at:'2026-09-10T10:00:00.000Z',revision:'b'.repeat(32),documents:[{kind:'nfse',document_id:'invoice',
          allocation_id:null,load_id:'load',attempt_id:null,status:'issued'}]}},
      deliveryItemsByStop:{stop:[{id:'item',fiscalDocumentId:'invoice',attemptId:'attempt',isHistorical:false,
        sku:'invoice',name:'Serviço',qty:2,unit:'UN',price:0,documentStatus:'in_transit'}]},
      instructions:[],checklist:{pre:{id:null,boundaryId:null,checkedItems:[]},post:{id:null,boundaryId:null,checkedItems:[]}},
      journey:{events:[],lastStartId:null,lastEndId:null},cargo:null};
    await openDelivery();await fillProof();
    expect(screen.queryByText('Registre a chegada antes do resultado da entrega.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await waitFor(()=>expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({stopId:'stop',expectedStatus:'arrived'})));
  });
});

describe('live delivery selection and refresh',()=>{
  async function openDetail(){const view=renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));return view;}
  async function updateStops(stops:Record<string,unknown>[]){await act(async()=>{client.setQueryData(['driver_delivery_stops',mocks.tenant,'driver','trip',mocks.actor],stops);await new Promise(resolve=>setTimeout(resolve,10));});}
  it('updates the open detail with departure, reference and status without reopening',async()=>{
    await openDetail();expect(screen.getByText('Saída não registrada')).toBeInTheDocument();
    await updateStops([{...mocks.stops[0],status:'delivered',actual_departure_at:'2026-10-06T12:34:00Z',dispatch_stop_documents:[{fiscal_documents:{invoice_number:null,reference_number:'443659'}}]}]);
    expect(screen.getByText('Outro: 443659')).toBeInTheDocument();expect(screen.getByText(/06\/10\/2026/)).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'TudoEntregue'})).toBeDisabled();expect(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/})).toBeEnabled();
  });
  it('makes refresh visible and disables actions until a delayed response arrives',async()=>{
    await openDetail();let finish!:(value:unknown)=>void;
    mocks.stopRead.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const refreshing=client.invalidateQueries({queryKey:['driver_delivery_stops']});
    expect(await screen.findByRole('status')).toHaveTextContent('Atualizando os dados');
    expect(screen.getByRole('button',{name:'TudoEntregue'})).toBeDisabled();
    finish({data:[{...mocks.stops[0],actual_departure_at:'2026-10-06T12:34:00Z'}],error:null});await act(async()=>{await refreshing;});
    expect(await screen.findByText(/06\/10\/2026/)).toBeInTheDocument();await waitFor(()=>expect(screen.getByRole('button',{name:'TudoEntregue'})).toBeEnabled());
  });
  it.each(['removed','reassigned','other tenant'])('invalidates a %s stop and does not reopen when the ID returns',async(mode)=>{
    await openDetail();await updateStops(mode==='removed'?[]:[{...mocks.stops[0],...(mode==='reassigned'?{dispatch_trip_id:'other-trip'}:{tenant_id:'other-tenant'})}]);
    expect(screen.queryByText('Entrega',{selector:'h2'})).not.toBeInTheDocument();
    await updateStops(mocks.stops);expect(screen.queryByText('Entrega',{selector:'h2'})).not.toBeInTheDocument();
  });
  it('updates the selected catalog and keeps only redelivery requests available after terminal update',async()=>{
    await openDetail();fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await updateStops([{...mocks.stops[0],status:'cancelled'}]);
    expect(screen.getByRole('status')).toHaveTextContent('Esta parada foi encerrada');
    expect(screen.getByRole('button',{name:'ENTREGUE'})).toBeDisabled();expect(screen.getByRole('button',{name:'OUTROS'})).toBeDisabled();
    expect(screen.getByRole('button',{name:'SOLICITAR REENTREGA'})).toBeEnabled();
  });
  it('renders the latest client and document in an open form while preserving proof fields',async()=>{
    await openDelivery();fireEvent.change(screen.getByLabelText(/Recebedor/),{target:{value:'Recebedor preservado'}});
    await updateStops([{...mocks.stops[0],clients:{company_name:'Cliente atualizado'},dispatch_stop_documents:[{fiscal_documents:{invoice_number:'443659',reference_number:null}}]}]);
    expect(await screen.findByText('Cliente atualizado',{selector:'p[class="text-sm font-semibold"]'})).toBeInTheDocument();
    expect(screen.getByText('Pedido 443659')).toBeInTheDocument();expect(screen.getByLabelText(/Recebedor/)).toHaveValue('Recebedor preservado');
  });
  it.each(['tenant','actor','trip'])('clears detail immediately on %s change even if the same stop ID exists',async(kind)=>{
    const view=await openDetail();
    if(kind==='tenant')mocks.tenant='tenant-two';else if(kind==='actor')mocks.actor='actor-two';else mocks.selectedTrip='trip-selected';
    view.rerender(<QueryClientProvider client={client}><DriverDeliveries/></QueryClientProvider>);
    expect(screen.queryByText('Entrega',{selector:'h2'})).not.toBeInTheDocument();
    await waitFor(()=>expect(mocks.stopRead).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Entrega',{selector:'h2'})).not.toBeInTheDocument();
  });
  it('ignores a late response from another tenant and clears its cached selection',async()=>{
    const view=await openDetail();let finish!:(value:unknown)=>void;
    mocks.stopRead.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const refreshing=client.invalidateQueries({queryKey:['driver_delivery_stops']});await screen.findByRole('status');
    mocks.tenant='tenant-two';mocks.stops=[{...mocks.stops[0],tenant_id:'tenant-two',clients:{company_name:'Cliente novo tenant'}}];
    view.rerender(<QueryClientProvider client={client}><DriverDeliveries/></QueryClientProvider>);
    await screen.findByRole('button',{name:/Cliente novo tenant/});
    finish({data:[{...mocks.stops[0],tenant_id:'tenant',clients:{company_name:'Resposta antiga'}}],error:null});
    await act(async()=>{await refreshing;});expect(screen.queryByText('Resposta antiga')).not.toBeInTheDocument();
    expect(screen.queryByText('Entrega',{selector:'h2'})).not.toBeInTheDocument();
  });
  it('ignores a late manual arrival response after changing tenant',async()=>{
    const view=renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    fireEvent.click(screen.getByRole('button',{name:'CHEGADA NO CLIENTE'}));let finish!:(value:unknown)=>void;
    mocks.arrival.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));await waitFor(()=>expect(mocks.arrival).toHaveBeenCalledTimes(1));
    mocks.tenant='tenant-two';view.rerender(<QueryClientProvider client={client}><DriverDeliveries/></QueryClientProvider>);
    finish({queued:false});await act(async()=>{await Promise.resolve();});
    expect(mocks.toast).not.toHaveBeenCalledWith({title:'Chegada registrada'});expect(mocks.create).not.toHaveBeenCalled();expect(mocks.location).not.toHaveBeenCalled();
  });
  it('ignores a late submitted response after switching actor',async()=>{
    const view=renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));fireEvent.click(screen.getByRole('button',{name:'TudoEntregue'}));await fillProof();
    let finish!:(value:unknown)=>void;mocks.submit.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));await waitFor(()=>expect(mocks.submit).toHaveBeenCalledTimes(1));
    mocks.actor='actor-two';view.rerender(<QueryClientProvider client={client}><DriverDeliveries/></QueryClientProvider>);
    finish({event_id:'old-event',operational_event_id:'old-occurrence'});await act(async()=>{await Promise.resolve();});
    expect(screen.queryByRole('button',{name:'Ver evento enviado à operação'})).not.toBeInTheDocument();
  });
  it('returns focus to the opener through real detail, catalog and form sheets',async()=>{
    mocks.realSheets=true;const user=(await import('@testing-library/user-event')).default.setup();renderPage();
    const opener=await screen.findByRole('button',{name:/Cliente QA/});await user.click(opener);
    await screen.findByRole('dialog',{name:'Entrega'});await user.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await screen.findByRole('dialog',{name:'Listagem de eventos'});await user.click(screen.getByRole('button',{name:'OUTROS'}));
    const dialog=await screen.findByRole('dialog',{name:'Dados do evento'});expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());expect(opener).toHaveFocus();
  });
});

describe('delivery selection lifecycle regressions',()=>{
  const key=['driver_delivery_stops','tenant','driver','trip','driver-user'];
  it('keeps a different stop selected when a late response updates the first stop, then reopens current data',async()=>{
    mocks.stops.push({...mocks.stops[0],id:'stop-two',clients:{company_name:'Segundo cliente'}});
    const view=renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));
    let finish!:(value:unknown)=>void;mocks.stopRead.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const refreshing=client.invalidateQueries({queryKey:['driver_delivery_stops']});await screen.findByRole('status');
    // Simulate an independent selection while the query is in flight.
    fireEvent.click(screen.getByRole('button',{name:/Segundo cliente/}));
    finish({data:[{...mocks.stops[0],notes:'Documento 443659',actual_departure_at:'2026-10-06T12:34:00Z'},mocks.stops[1]],error:null});
    await act(async()=>{await refreshing;});
    expect(screen.queryByText('Outro: 443659')).not.toBeInTheDocument();expect(screen.getByText('Saída não registrada')).toBeInTheDocument();
    mocks.realSheets=true;view.rerender(<QueryClientProvider client={client}><DriverDeliveries/></QueryClientProvider>);
    const user=(await import('@testing-library/user-event')).default.setup();await user.keyboard('{Escape}');
    await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button',{name:/Cliente QA/}));
    expect(await screen.findByText('Outro: 443659')).toBeInTheDocument();expect(screen.getByText(/06\/10\/2026/)).toBeInTheDocument();
  });
  it('closes a removed catalog permanently and rejects a later resurrection of the same ID',async()=>{
    renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));
    await act(async()=>{client.setQueryData(key,[]);await new Promise(resolve=>setTimeout(resolve,10));});
    expect(screen.queryByText('Listagem de eventos')).not.toBeInTheDocument();
    await act(async()=>{client.setQueryData(key,mocks.stops);await new Promise(resolve=>setTimeout(resolve,10));});
    expect(screen.queryByText('Listagem de eventos')).not.toBeInTheDocument();
  });
  it('shows explicit absent document and departure values',async()=>{
    renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));
    expect(screen.getByText('Outro: —')).toBeInTheDocument();expect(screen.getByText('Saída não registrada')).toBeInTheDocument();expect(screen.getByText('Sem previsão cadastrada')).toBeInTheDocument();
  });
  it('blocks a refreshed read failure even when an owned cached snapshot keeps the detail visible',async()=>{
    renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));await waitFor(()=>expect(mocks.snapshotPut).toHaveBeenCalled());
    mocks.readError=true;await act(async()=>{await client.invalidateQueries({queryKey:['driver_delivery_stops']});});
    await waitFor(()=>expect(screen.getByRole('button',{name:'TudoEntregue'})).toBeDisabled());
    expect(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/})).toBeDisabled();expect(mocks.submit).not.toHaveBeenCalled();
  });
  it('does not submit manual arrival after another session terminates the stop',async()=>{
    renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));fireEvent.click(screen.getByRole('button',{name:'CHEGADA NO CLIENTE'}));
    await act(async()=>{client.setQueryData(key,[{...mocks.stops[0],status:'delivered'}]);await new Promise(resolve=>setTimeout(resolve,10));});
    expect(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/})).toBeDisabled();
    expect(mocks.arrival).not.toHaveBeenCalled();expect(mocks.create).not.toHaveBeenCalled();
  });
  it('clears form proof before a different actor starts a new attempt',async()=>{
    const view=renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));fireEvent.click(screen.getByRole('button',{name:'TudoEntregue'}));fireEvent.change(screen.getByLabelText(/Recebedor/),{target:{value:'Ator anterior'}});
    mocks.actor='actor-two';view.rerender(<QueryClientProvider client={client}><DriverDeliveries/></QueryClientProvider>);
    await waitFor(()=>expect(screen.queryByLabelText(/Recebedor/)).not.toBeInTheDocument());
    fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));fireEvent.click(screen.getByRole('button',{name:'TudoEntregue'}));
    expect(screen.getByLabelText(/Recebedor/)).toHaveValue('');
  });
});

describe('context generation and snapshot boundaries',()=>{
  it('ignores an old success even after returning to the same actor and opening a fresh form',async()=>{
    const view=renderPage();fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));fireEvent.click(screen.getByRole('button',{name:'TudoEntregue'}));await fillProof();
    let finish!:(value:unknown)=>void;mocks.submit.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    fireEvent.click(screen.getByRole('button',{name:/^(Lançar evento|Confirmar entrega)$/}));await waitFor(()=>expect(mocks.submit).toHaveBeenCalled());
    mocks.actor='actor-two';view.rerender(<QueryClientProvider client={client}><DriverDeliveries/></QueryClientProvider>);
    await waitFor(()=>expect(screen.queryByLabelText(/Recebedor/)).not.toBeInTheDocument());
    mocks.actor='driver-user';view.rerender(<QueryClientProvider client={client}><DriverDeliveries/></QueryClientProvider>);
    fireEvent.click(await screen.findByRole('button',{name:/Cliente QA/}));fireEvent.click(screen.getByRole('button',{name:'TudoEntregue'}));
    fireEvent.change(screen.getByLabelText(/Recebedor/),{target:{value:'Novo rascunho'}});
    finish({event_id:'old-event',operational_event_id:'old-occurrence'});await act(async()=>{await Promise.resolve();});
    expect(screen.getByLabelText(/Recebedor/)).toHaveValue('Novo rascunho');expect(screen.queryByRole('button',{name:'Ver evento enviado à operação'})).not.toBeInTheDocument();
  });
  it.each(['tenant','actor'])('rejects an offline snapshot belonging to a different %s',async(kind)=>{
    mocks.online=false;mocks.liveDriver=false;mocks.liveTrip=false;mocks.stops=[];
    mocks.snapshot={tenantId:kind==='tenant'?'other-tenant':'tenant',actorId:kind==='actor'?'other-actor':'driver-user',tripId:'trip'};
    renderPage();expect(await screen.findByRole('alert')).toHaveTextContent('Falha de rede');
    expect(screen.queryByRole('button',{name:/Cliente QA/})).not.toBeInTheDocument();expect(mocks.create).not.toHaveBeenCalled();
  });
});

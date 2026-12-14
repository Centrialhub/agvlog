import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {DriverDeliveryCorrectionSheet} from '@/components/driver/deliveries/DriverDeliveryCorrectionSheet';
import type {DriverStop} from '@/components/driver/deliveries/driverDeliveryEvents';
import {baselineReceiptScanQualityPolicy} from '@/lib/driver/receiptQualityPolicy';
import {notifyDeliveryConfirmed} from '@/lib/driver/driverDeliveryConfirmation';
import type {ReceiptScanResult} from '@/lib/driver/receiptScan';
const mocks=vi.hoisted(()=>({rpc:vi.fn(),create:vi.fn(),enqueue:vi.fn(),submit:vi.fn(),records:[] as Record<string,unknown>[],toast:vi.fn(),policy:vi.fn(),close:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc}}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:mocks.toast})}));
vi.mock('@/lib/driver/driverDeliverySubmission',async original=>({...await original<typeof import('@/lib/driver/driverDeliverySubmission')>(),createDeliverySubmission:mocks.create,invalidateDeliveryQueries:vi.fn()}));
vi.mock('@/lib/driver/driverDeliveryOfflineStore',()=>({driverDeliveryOfflineStore:{list:async()=>mocks.records}}));
vi.mock('@/lib/driver/receiptQualityPolicy',async original=>({...await original<typeof import('@/lib/driver/receiptQualityPolicy')>(),resolveReceiptScanQualityPolicy:mocks.policy}));
vi.mock('@/components/driver/DeliveryReceiptScanner',()=>({default:({required,onChange}:{required:boolean;onChange:(scan:ReceiptScanResult)=>void})=><div><p>{required?'Foto obrigatória':'Foto opcional'}</p><button onClick={()=>onChange({original:new File(['photo'],'receipt.jpg',{type:'image/jpeg'}),processed:new File(['processed'],'receipt.jpg',{type:'image/jpeg'}),quality:{accepted:true}} as ReceiptScanResult)}>Fotografar teste</button></div>}));
const tenant='20000000-0000-4000-8000-000000000001',actor='10000000-0000-4000-8000-000000000003',trip='80000000-0000-4000-8000-000000000001',stopId='82000000-0000-4000-8000-000000000001';
const docId='90000000-0000-4000-8000-000000000001',load='70000000-0000-4000-8000-000000000001',previous='a1000000-0000-4000-8000-000000000001';
const request='b1000000-0000-4000-8000-000000000001';
const stop={id:stopId,tenant_id:tenant,dispatch_trip_id:trip,status:'delivered',client_id:null} as DriverStop;
const note=(photos:string[]=[])=>({document_id:docId,invoice_number:'635002',load_id:load,correction_of:previous,revision:'a'.repeat(64),outcome:'delivered',receiver_name:'Recebedor anterior',receiver_document:'',delivery_date:'2026-01-02',entry_mode:'all_delivered',photo_paths:photos,returned_items:{},items:[]});
let client:QueryClient;
beforeEach(()=>{
 vi.clearAllMocks();mocks.records=[];Object.defineProperty(navigator,'onLine',{configurable:true,value:true});client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 mocks.rpc.mockResolvedValue({data:{tenant_id:tenant,actor_id:actor,trip_id:trip,stop_id:stopId,documents:[note(['receipt-existing'])]},error:null});
 mocks.create.mockReturnValue({enqueue:mocks.enqueue,submit:mocks.submit});mocks.enqueue.mockResolvedValue({queued:true,request_id:request,needs_attention:false});mocks.submit.mockResolvedValue({queued:true,request_id:request,needs_attention:false});
 mocks.policy.mockResolvedValue(baselineReceiptScanQualityPolicy(tenant,null));
});
afterEach(()=>{cleanup();client.clear();});
function show(){return render(<QueryClientProvider client={client}><DriverDeliveryCorrectionSheet stop={stop} tenantId={tenant} actorId={actor} onClose={mocks.close}/></QueryClientProvider>);}
async function choose(){await screen.findByRole('option',{name:'NF 635002'});fireEvent.change(screen.getByLabelText('Nota fiscal'),{target:{value:docId}});}
it('edits a finalized invoice, keeps its existing canhoto and queues a correction rather than claiming a server ACK',async()=>{
 show();await choose();expect(screen.getByLabelText('Recebedor *')).toHaveValue('Recebedor anterior');
 fireEvent.change(screen.getByLabelText('Recebedor *'),{target:{value:'Recebedor corrigido'}});
 fireEvent.change(screen.getByLabelText('O que está corrigindo? *'),{target:{value:'Correção do nome do recebedor'}});
 fireEvent.click(screen.getByRole('button',{name:'Salvar correção'}));
 await waitFor(()=>expect(mocks.enqueue).toHaveBeenCalledTimes(1));
 expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({tripId:trip,stopId,details:expect.objectContaining({receiver_name:'Recebedor corrigido',correction_photo_paths:['receipt-existing'],
  correction_payload:expect.objectContaining({document_id:docId,correction_of:previous,revision:'a'.repeat(64)})})}));
 expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({title:'Correção salva no aparelho'}));expect(mocks.close).not.toHaveBeenCalled();
 await waitFor(()=>expect(mocks.submit).toHaveBeenCalledOnce());
 expect(screen.getByRole('status')).toHaveTextContent('Correção salva — aguardando confirmação');
});
it('requires a photo for a Tudo Entregue correction when there is no existing exclusive canhoto',async()=>{
 mocks.rpc.mockResolvedValue({data:{tenant_id:tenant,actor_id:actor,trip_id:trip,stop_id:stopId,documents:[note()]},error:null});
 show();await choose();fireEvent.change(screen.getByLabelText('O que está corrigindo? *'),{target:{value:'Anexar comprovante desta nota'}});
 expect(await screen.findByText('Foto obrigatória')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Salvar correção'})).toBeDisabled();expect(mocks.enqueue).not.toHaveBeenCalled();
});
it('hides a correction response belonging to another tenant',async()=>{
 mocks.rpc.mockResolvedValue({data:{tenant_id:'20000000-0000-4000-8000-000000000002',actor_id:actor,trip_id:trip,stop_id:stopId,documents:[note()]},error:null});
 show();expect(await screen.findByRole('alert')).toHaveTextContent('incompatível com a sessão');expect(screen.queryByRole('option',{name:'NF 635002'})).not.toBeInTheDocument();
});
it('allows a new photo without an extra typed reason and confirms only after the server result',async()=>{
 let finish!:(value:unknown)=>void;mocks.submit.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 show();await choose();fireEvent.click(await screen.findByRole('button',{name:'Fotografar teste'}));
 await waitFor(()=>expect(screen.getByRole('button',{name:'Salvar correção'})).toBeEnabled());
 fireEvent.click(screen.getByRole('button',{name:'Salvar correção'}));
 await waitFor(()=>expect(mocks.submit).toHaveBeenCalledOnce());
 expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({receiptScan:expect.objectContaining({qualityConfirmed:true}),details:expect.objectContaining({
  notes:'Atualização do canhoto da nota fiscal',correction_payload:expect.objectContaining({document_id:docId,reason:'Atualização do canhoto da nota fiscal'})})}));
 expect(mocks.close).not.toHaveBeenCalled();expect(mocks.toast).not.toHaveBeenCalledWith(expect.objectContaining({title:'Correção confirmada'}));
 await act(async()=>finish({queued:false,event_id:crypto.randomUUID(),operational_event_id:crypto.randomUUID(),replayed:false}));
 await waitFor(()=>expect(mocks.close).toHaveBeenCalledOnce());
 expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({title:'Correção confirmada'}));expect(mocks.enqueue).toHaveBeenCalledOnce();
});
it('reopens the saved immutable correction without permitting a second photo/submission and handles its later worker ACK',async()=>{
 mocks.records=[{requestId:request,tripId:trip,stopId,state:'needs_attention',details:{correction_payload:{document_id:docId}},attention:{message:'Tempo esgotado sem confirmação'}}];
 show();await choose();
 await waitFor(()=>expect(screen.getByRole('status')).toHaveTextContent('Correção requer conferência'));
 expect(screen.getByRole('status')).toHaveTextContent('Tempo esgotado sem confirmação');
 expect(screen.getByRole('button',{name:'Salvar correção'})).toBeDisabled();expect(mocks.create).not.toHaveBeenCalled();
 act(()=>notifyDeliveryConfirmed({tenantId:'foreign',actorId:actor,stopId,requestId:request}));expect(mocks.close).not.toHaveBeenCalled();
 act(()=>notifyDeliveryConfirmed({tenantId:tenant,actorId:actor,stopId,requestId:request}));
 expect(mocks.close).toHaveBeenCalledOnce();expect(mocks.enqueue).not.toHaveBeenCalled();
});

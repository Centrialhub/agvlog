import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {MemoryRouter} from 'react-router-dom';
import {DriverDeliveryBatchSheet} from '@/components/driver/deliveries/DriverDeliveryBatchSheet';
import type {DriverStop} from '@/components/driver/deliveries/driverDeliveryEvents';
import type {ReceiptScanQualityPolicy} from '@/lib/driver/receiptQualityPolicy';
const mocks=vi.hoisted(()=>({create:vi.fn(),list:vi.fn(),photo:0,fail:false}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:vi.fn()}}));
vi.mock('@/lib/driver/driverDeliveryOfflineStore',()=>({driverDeliveryOfflineStore:{list:mocks.list}}));
vi.mock('@/lib/driver/driverDeliverySubmission',()=>({createDeliverySubmission:mocks.create,enqueueDeliveryImmediately:async(attempt:{enqueue:()=>Promise<unknown>})=>attempt.enqueue(),deliveryErrorMessage:(e:Error)=>e.message,
 invalidateDeliveryQueries:vi.fn(),replayPendingDeliverySubmissions:vi.fn()}));
vi.mock('@/lib/driver/receiptScan',()=>({confirmReceiptScanQuality:(value:unknown)=>value}));
vi.mock('@/components/driver/DeliveryReceiptScanner',()=>({default:({onChange}:{onChange:(value:unknown)=>void})=><button onClick={()=>{
 const file=new File([`receipt-${++mocks.photo}`],`receipt-${mocks.photo}.jpg`,{type:'image/jpeg'});onChange({original:file,processed:file,quality:{accepted:true}});
 }}>Fotografar</button>}));
const snapshot={version:1 as const,tenant_id:'tenant',actor_id:'actor',trip_id:'trip',stop_id:'stop',revision:'a'.repeat(32),captured_at:'2026-12-14T10:00:00Z',
 documents:['one','two','three'].map(id=>({kind:'nfe' as const,document_id:id,allocation_id:`a-${id}`,load_id:'load',attempt_id:`attempt-${id}`,status:'in_transit'}))};
const stop={id:'stop',status:'arrived',dispatch_trip_id:'trip',clients:{company_name:'Cliente'},dispatch_stop_documents:['one','two','three'].map((id,index)=>({fiscal_documents:{id,invoice_number:String(index+101),remitter:`Fornecedor ${index+1}`,remitter_cnpj:'123'}}))} as DriverStop;
function mount(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});render(<MemoryRouter><QueryClientProvider client={client}><DriverDeliveryBatchSheet tenantId="tenant" actorId="actor" tripId="trip" stop={stop} snapshot={snapshot} products={[]}
 qualityPolicy={{} as ReceiptScanQualityPolicy} loading={false} error={false} disabled={false} onRefresh={vi.fn()} onClose={vi.fn()}/></QueryClientProvider></MemoryRouter>);}
async function photograph(note:string){const card=screen.getByRole('region',{name:`Nota ${note}`});fireEvent.click(within(card).getByRole('button',{name:'Tirar foto desta nota'}));fireEvent.click(within(card).getByRole('button',{name:'Fotografar'}));}
beforeEach(()=>{vi.clearAllMocks();mocks.photo=0;mocks.fail=false;mocks.list.mockResolvedValue([]);mocks.create.mockImplementation(input=>({enqueue:vi.fn(async()=>{
 if(mocks.fail&&input.details.target_document_id==='two')throw Error('Armazenamento indisponível');return{queued:true,request_id:`request-${input.details.target_document_id}`};
})}));});
afterEach(cleanup);
it('shares receiver/date but persists two distinct receipts and leaves the photo-less third invoice pending',async()=>{
 mount();await waitFor(()=>expect(mocks.list).toHaveBeenCalled());
 fireEvent.change(screen.getByLabelText('Recebedor *'),{target:{value:'Maria'}});
 await photograph('101');await photograph('102');
 fireEvent.click(screen.getByRole('button',{name:'Enviar baixas (2)'}));
 await waitFor(()=>expect(mocks.create).toHaveBeenCalledTimes(2));
 const [one,two]=mocks.create.mock.calls.map(call=>call[0]);
 expect(one.details).toMatchObject({target_document_id:'one',receiver_name:'Maria',invoice_batch_sequence:0});
 expect(two.details).toMatchObject({target_document_id:'two',receiver_name:'Maria',invoice_batch_sequence:1,delivery_date:one.details.delivery_date,invoice_batch_id:one.details.invoice_batch_id});
 expect(one.receiptScan.processed.name).toBe('receipt-1.jpg');expect(two.receiptScan.processed.name).toBe('receipt-2.jpg');
 expect(within(screen.getByRole('region',{name:'Nota 103'})).getByText('Sem foto — pendente')).toBeTruthy();
 expect(screen.queryByText('Confirmada')).toBeNull();
});
it('preserves the failed invoice attempt and does not duplicate the already saved invoice on retry',async()=>{
 mocks.fail=true;mount();await waitFor(()=>expect(mocks.list).toHaveBeenCalled());fireEvent.change(screen.getByLabelText('Recebedor *'),{target:{value:'Maria'}});
 await photograph('101');await photograph('102');fireEvent.click(screen.getByRole('button',{name:'Enviar baixas (2)'}));
 await screen.findByText('Armazenamento indisponível');mocks.fail=false;
 fireEvent.click(screen.getByRole('button',{name:'Enviar baixas (1)'}));
 await waitFor(()=>expect(screen.getByRole('button',{name:'Enviar baixas (0)'})).toBeTruthy());
 expect(mocks.create).toHaveBeenCalledTimes(2);
});
it('orders later photos after previously sent invoices even when their invoice row is earlier',async()=>{
 mount();await waitFor(()=>expect(mocks.list).toHaveBeenCalled());fireEvent.change(screen.getByLabelText('Recebedor *'),{target:{value:'Maria'}});
 await photograph('102');fireEvent.click(screen.getByRole('button',{name:'Enviar baixas (1)'}));
 await waitFor(()=>expect(screen.getByRole('button',{name:'Enviar baixas (0)'})).toBeTruthy());
 await photograph('101');fireEvent.click(screen.getByRole('button',{name:'Enviar baixas (1)'}));
 await waitFor(()=>expect(mocks.create).toHaveBeenCalledTimes(2));
 expect(mocks.create.mock.calls[0][0].details).toMatchObject({target_document_id:'two',invoice_batch_sequence:0});
 expect(mocks.create.mock.calls[1][0].details).toMatchObject({target_document_id:'one',invoice_batch_sequence:1});
});

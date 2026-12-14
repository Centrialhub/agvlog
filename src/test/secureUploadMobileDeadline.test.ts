import {afterEach,describe,expect,it,vi} from 'vitest';
import {uploadSecureFile} from '@/lib/secureUpload';
const mocks=vi.hoisted(()=>({invoke:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:mocks.invoke}}}));
vi.mock('@/lib/uploadPolicy',()=>({validateUploadContent:vi.fn().mockResolvedValue(undefined)}));
vi.mock('@/lib/observability/correlation',()=>({getCorrelationId:()=> 'synthetic-correlation'}));
afterEach(()=>{vi.useRealTimers();vi.clearAllMocks();});
const request=()=>({tenantId:'tenant',bucket:'receipts' as const,folder:'deliveries/trip/stop',file:new File(['synthetic'],'photo.jpg',{type:'image/jpeg'}),kind:'image' as const,
 evidence:{requestId:'request',slot:'receipt:original',sha256:'a'.repeat(64)}});
describe('mobile evidence upload deadline',()=>{
 it('allows a slow mobile upload past twenty seconds and preserves its cancellation signal',async()=>{
  vi.useFakeTimers();let finish!:(value:unknown)=>void;
  mocks.invoke.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const pending=uploadSecureFile(request());await vi.advanceTimersByTimeAsync(25000);
  expect(mocks.invoke.mock.calls[0][1].signal.aborted).toBe(false);
  finish({data:{path:'confirmed-path'},error:null});await expect(pending).resolves.toBe('confirmed-path');
 });
 it('still aborts an unconfirmed upload at a bounded sixty seconds',async()=>{
  vi.useFakeTimers();mocks.invoke.mockImplementation(()=>new Promise(()=>{}));
  const pending=expect(uploadSecureFile(request())).rejects.toThrow('Tempo esgotado sem confirmação');
  await vi.advanceTimersByTimeAsync(60000);await pending;
  expect(mocks.invoke.mock.calls[0][1].signal.aborted).toBe(true);
 });
 it('preserves network and relay error identities for safe retry instead of losing them in the generic message',async()=>{
  mocks.invoke.mockResolvedValueOnce({data:null,error:Object.assign(new Error('Failed to send a request to the Edge Function'),{name:'FunctionsFetchError'})});
  await expect(uploadSecureFile(request())).rejects.toMatchObject({code:'fetch_failed'});
  mocks.invoke.mockResolvedValueOnce({data:null,error:Object.assign(new Error('Relay unavailable'),{name:'FunctionsRelayError'})});
  await expect(uploadSecureFile(request())).rejects.toMatchObject({code:'edge_relay_error',status:503});
 });
});

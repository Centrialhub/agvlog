import {beforeEach,expect,it,vi} from 'vitest';
import {enqueueDeliveryImmediately} from '@/lib/driver/driverDeliverySubmission';
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:vi.fn()}}));
const queued={queued:true as const,request_id:'request',stop_id:'stop',event_key:'entregue',needs_attention:false,attention_code:null};
const ack={queued:false as const,event_id:'event',operational_event_id:'operation',replayed:false};
beforeEach(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:true});});
it('starts immediately after persistence and returns without waiting for the network',async()=>{
 let persist!:(value:typeof queued)=>void,confirm!:(value:typeof ack)=>void;
 const attempt={enqueue:vi.fn(()=>new Promise<typeof queued>(resolve=>{persist=resolve;})),submit:vi.fn(()=>new Promise<typeof ack>(resolve=>{confirm=resolve;}))};
 const confirmed=vi.fn();const saving=enqueueDeliveryImmediately(attempt,confirmed);
 expect(attempt.submit).not.toHaveBeenCalled();persist(queued);expect(await saving).toEqual(queued);
 expect(attempt.submit).toHaveBeenCalledOnce();expect(confirmed).not.toHaveBeenCalled();confirm(ack);
 await vi.waitFor(()=>expect(confirmed).toHaveBeenCalledWith(ack));
});
it('keeps offline work in the durable queue without attempting transport',async()=>{
 Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
 const attempt={enqueue:vi.fn().mockResolvedValue(queued),submit:vi.fn()};
 expect(await enqueueDeliveryImmediately(attempt)).toEqual(queued);expect(attempt.submit).not.toHaveBeenCalled();
});
it('does not start transport when the local save fails',async()=>{
 const attempt={enqueue:vi.fn().mockRejectedValue(Error('storage unavailable')),submit:vi.fn()};
 await expect(enqueueDeliveryImmediately(attempt)).rejects.toThrow('storage unavailable');expect(attempt.submit).not.toHaveBeenCalled();
});
it('never reports a queued retry as confirmed or bypasses attention',async()=>{
 const confirmed=vi.fn(),attempt={enqueue:vi.fn().mockResolvedValue(queued),submit:vi.fn().mockResolvedValue(queued)};
 await enqueueDeliveryImmediately(attempt,confirmed);await Promise.resolve();expect(confirmed).not.toHaveBeenCalled();
 attempt.enqueue.mockResolvedValue({...queued,needs_attention:true});attempt.submit.mockClear();
 await enqueueDeliveryImmediately(attempt,confirmed);expect(attempt.submit).not.toHaveBeenCalled();
});
it('leaves transport failures to the existing durable retry path without a false confirmation',async()=>{
 const confirmed=vi.fn(),attempt={enqueue:vi.fn().mockResolvedValue(queued),submit:vi.fn().mockRejectedValue(Error('network error'))};
 expect(await enqueueDeliveryImmediately(attempt,confirmed)).toEqual(queued);await Promise.resolve();expect(confirmed).not.toHaveBeenCalled();
});

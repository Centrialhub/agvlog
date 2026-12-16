import {beforeEach,expect,it,vi} from 'vitest';
import {submitExternalHistory,readPendingExternalHistory,type ExternalHistoryCommand} from '@/lib/loads/externalHistory';
const tenant='20000000-0000-4000-8000-000000000001',actor='10000000-0000-4000-8000-000000000001',doc='90000000-0000-4000-8000-000000000001';
const input={label:'Entregas externas',external_reference:null,document_ids:[doc],confirmed_external_delivery:true as const};
const ack=(p:ExternalHistoryCommand)=>({mode:'external_history',group_id:'98000000-0000-4000-8000-000000000001',tenant_id:tenant,actor_id:actor,request_id:p.request_id,document_ids:p.document_ids,document_count:p.document_ids.length});
function setup(){return {storage:localStorage,uuid:vi.fn(()=>crypto.randomUUID()),assertScope:vi.fn(),lock:async<T>(_key:string,work:()=>Promise<T>)=>work(),send:vi.fn(async(p:ExternalHistoryCommand):Promise<{data:unknown;error:unknown}>=>({data:ack(p),error:null}))};}
beforeEach(()=>localStorage.clear());
it('recovers the exact saved command after a lost response',async()=>{
 const deps=setup();deps.send.mockRejectedValueOnce(new Error('offline'));await expect(submitExternalHistory(deps,tenant,actor,'registro',input)).rejects.toThrow();
 const saved=readPendingExternalHistory(localStorage,tenant,actor)[0];expect(saved.payload.confirmed_external_delivery).toBe(true);
 await submitExternalHistory(deps,tenant,actor,'registro');expect(deps.send.mock.calls[1][0]).toEqual(deps.send.mock.calls[0][0]);expect(deps.uuid).toHaveBeenCalledTimes(1);expect(localStorage.length).toBe(0);
});
it('preserves an invalid or wrong-scope ACK and prevents an edited replacement',async()=>{
 const deps=setup();deps.send.mockResolvedValueOnce({data:{},error:null});await expect(submitExternalHistory(deps,tenant,actor,'registro',input)).rejects.toThrow('não confirmou');
 await expect(submitExternalHistory(deps,tenant,actor,'registro',{...input,label:'Outra seleção'})).rejects.toThrow('Recupere');
 deps.send.mockImplementationOnce(async p=>({data:{...ack(p),tenant_id:actor},error:null}));await expect(submitExternalHistory(deps,tenant,actor,'registro')).rejects.toThrow('incompatível');expect(localStorage.length).toBe(1);
});
it('does not drop a previously uncertain request when permission to recover is later denied',async()=>{
 const deps=setup();deps.send.mockRejectedValueOnce(new Error('offline'));await expect(submitExternalHistory(deps,tenant,actor,'registro',input)).rejects.toThrow();
 deps.send.mockResolvedValueOnce({data:null,error:{code:'42501',message:'not_authorized'}});await expect(submitExternalHistory(deps,tenant,actor,'registro')).rejects.toBeTruthy();expect(localStorage.length).toBe(1);
});
it('keeps other account storage isolated and leaves unrelated pending work intact',async()=>{
 const deps=setup();localStorage.setItem('agvlog:load-creation:v1:other','preserved');deps.send.mockRejectedValueOnce(new Error('offline'));await expect(submitExternalHistory(deps,tenant,actor,'registro',input)).rejects.toThrow();
 expect(readPendingExternalHistory(localStorage,tenant,tenant)).toEqual([]);expect(localStorage.getItem('agvlog:load-creation:v1:other')).toBe('preserved');
});

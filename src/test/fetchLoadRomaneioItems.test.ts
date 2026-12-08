import {beforeEach,expect,it,vi} from 'vitest';
import {fetchLoadRomaneioItems} from '@/lib/loads/fetchLoadRomaneioItems';
const mock=vi.hoisted(()=>({rpc:vi.fn(),signal:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc}}));
const load='00000000-0000-4000-8000-000000000001',tenant='00000000-0000-4000-8000-000000000002';
const row={id:'00000000-0000-4000-8000-000000000003',load_id:load,fiscal_document_id:null,weight_kg:2,pallet_count:1,fiscal_documents:null};
beforeEach(()=>{vi.clearAllMocks();mock.rpc.mockImplementation(()=>{const result=Promise.resolve({data:[row],error:null});return Object.assign(result,{abortSignal:mock.signal.mockReturnValue(result)});});});
it('reads a complete consolidated snapshot for the exact tenant and unique loads',async()=>{
 const result=await fetchLoadRomaneioItems(tenant,[load,load]);expect(result).toEqual([row]);expect(mock.rpc).toHaveBeenCalledExactlyOnceWith('get_load_romaneio_items_v1',{_tenant_id:tenant,_load_ids:[load]});
});
it('keeps cancellation on the snapshot request',async()=>{const c=new AbortController();await fetchLoadRomaneioItems(tenant,[load],c.signal);expect(mock.signal).toHaveBeenCalledWith(c.signal);});
it('rejects a failed snapshot instead of printing partial data',async()=>{mock.rpc.mockResolvedValue({data:null,error:new Error('Falha de leitura')});await expect(fetchLoadRomaneioItems(tenant,[load])).rejects.toThrow('Falha de leitura');});
it('rejects a snapshot for another load',async()=>{mock.rpc.mockResolvedValue({data:[{...row,load_id:tenant}],error:null});await expect(fetchLoadRomaneioItems(tenant,[load])).rejects.toThrow('incompatível');});

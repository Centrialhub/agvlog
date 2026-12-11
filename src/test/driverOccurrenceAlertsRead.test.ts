import {beforeEach,it,expect,vi} from 'vitest';
import {readDriverOccurrenceAlerts} from '@/hooks/useDriverOccurrenceAlerts';
const mock=vi.hoisted(()=>({rows:[] as unknown[],error:null as unknown,eq:vi.fn(),select:vi.fn(),limit:vi.fn(),or:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>{const builder={select:mock.select,eq:mock.eq,or:mock.or,limit:mock.limit,is:vi.fn(),neq:vi.fn(),order:vi.fn(),abortSignal:vi.fn(async()=>({data:mock.rows,error:mock.error}))};
 for(const method of [builder.select,builder.eq,builder.or,builder.limit,builder.is,builder.neq,builder.order])method.mockImplementation(()=>builder);
 return {supabase:{from:()=>builder}};
});
const tenant='20000000-0000-4000-8000-000000000001';
const row={id:'c0000000-0000-4000-8000-000000000001',tenant_id:tenant,event_type:'partial_delivery',description:'Item devolvido',label:null,event_label:null,created_at:'2026-12-11T12:00:00Z',resolved_at:null};
beforeEach(()=>{mock.rows=[row];mock.error=null;mock.eq.mockClear();mock.limit.mockClear();});
it('bounds the background read and filters the requested tenant and explicit driver or operation-redelivery source',async()=>{
 expect(await readDriverOccurrenceAlerts(tenant)).toEqual([row]);expect(mock.eq).toHaveBeenCalledWith('tenant_id',tenant);expect(mock.or).toHaveBeenCalledWith('payload->>source.eq.driver_app,and(payload->>source.eq.operation,report_details->>event_subtype.eq.solicitar_reentrega)');expect(mock.limit).toHaveBeenCalledWith(30);
});
it('refuses a cross-tenant response and propagates transport failures instead of an empty inbox',async()=>{
 mock.rows=[{...row,tenant_id:'20000000-0000-4000-8000-000000000002'}];await expect(readDriverOccurrenceAlerts(tenant)).rejects.toThrow('fora da empresa');
 mock.error=new Error('Timeout');await expect(readDriverOccurrenceAlerts(tenant)).rejects.toThrow('Timeout');
});

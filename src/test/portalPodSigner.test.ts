// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({rpc:vi.fn(),claims:vi.fn(),info:vi.fn(),sign:vi.fn(),create:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:(url:string,key:string,options:unknown)=>{
 m.create(url,key,options);if(key==='anon')return {auth:{getClaims:m.claims},rpc:m.rpc};
 return {from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:async()=>({data:{id:'pod',fiscal_document_id:'document'},error:null})})})})}),storage:{from:()=>({info:m.info,createSignedUrl:m.sign})}};
}}));
let handler:(r:Request)=>Promise<Response>;
const tenant='21000000-0000-4000-8000-000000000001';
beforeAll(async()=>{
 vi.stubGlobal('Deno',{env:{get:(key:string)=>({SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service'} as Record<string,string>)[key]},serve:(fn:typeof handler)=>{handler=fn;}});
 const entry='../../supabase/functions/get-client-pod-signed-url/index.ts';await import(entry);
});
afterAll(()=>vi.unstubAllGlobals());
beforeEach(()=>{
 vi.clearAllMocks();m.claims.mockResolvedValue({data:{claims:{sub:'verified-actor'}},error:null});
 m.rpc.mockImplementation(async(name:string)=>({data:name==='get_client_pod_metadata'?[{storage_bucket:'receipts',storage_path:'scoped-proof'}]:null,error:null}));
 m.info.mockResolvedValue({data:{contentType:'image/jpeg'},error:null});m.sign.mockResolvedValue({data:{signedUrl:'https://fixture.invalid/signed'},error:null});
});
const request=(mode:string='download',active=tenant)=>new Request('https://fixture.invalid/pod',{method:'POST',headers:{Authorization:'Bearer fixture.'+Buffer.from(JSON.stringify({active_tenant_id:active})).toString('base64url')+'.fixture','x-agvlog-tenant-id':active},body:JSON.stringify({tenant_id:tenant,pod_id:'pod',mode})});
describe('actual POD signer with synthetic Auth/Storage transport',()=>{
 it('rechecks and audits under the verified caller before returning an attachment URL',async()=>{
  const r=await handler(request());expect(r.status).toBe(200);expect(await r.json()).toEqual({signed_url:'https://fixture.invalid/signed'});
  expect(m.rpc.mock.calls.map(c=>c[0])).toEqual(['get_client_pod_metadata','log_client_pod_access_v1']);
  expect(m.rpc.mock.calls[1][1]).toEqual({_tenant_id:tenant,_pod_id:'pod',_success:true,_source:'portal_pod_download'});
  expect(m.sign).toHaveBeenCalledWith('scoped-proof',300,{download:'canhoto-pod.jpg'});
 });
 it('previews inline with the same scoped authorization and a distinct audit source',async()=>{
  expect((await handler(request('preview'))).status).toBe(200);
  expect(m.sign).toHaveBeenCalledWith('scoped-proof',300,undefined);expect(m.rpc.mock.calls[1][1]._source).toBe('portal_pod_preview');
 });
 it('never returns a URL when audit reauthorization fails or scope mismatches',async()=>{
  m.rpc.mockImplementation(async(name:string)=>name==='get_client_pod_metadata'?{data:{storage_path:'scoped-proof'},error:null}:{data:null,error:{message:'access_denied'}});
  const failed=await handler(request());expect(failed.status).toBe(500);expect(await failed.text()).not.toContain('signed_url');
  m.sign.mockClear();expect((await handler(request('download','21000000-0000-4000-8000-000000000002'))).status).toBe(409);expect(m.sign).not.toHaveBeenCalled();
 });
 it('logs an unavailable file without an unsupported audit argument and refuses invalid modes',async()=>{
  m.info.mockResolvedValue({data:null,error:{message:'Object missing'}});expect((await handler(request())).status).toBe(500);
  expect(m.rpc.mock.calls[1][1]).toEqual({_tenant_id:tenant,_pod_id:'pod',_success:false,_source:'portal_pod_download'});
  m.rpc.mockClear();expect((await handler(request('unknown'))).status).toBe(400);expect(m.rpc).not.toHaveBeenCalled();
 });
});

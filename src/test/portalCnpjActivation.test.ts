// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createPortalCnpjActivationHandler } from '../../supabase/functions/portal-cnpj-activate/handler';
import { normalizePortalCnpj, portalCnpjLoginEmail, validatePortalNewPassword } from '@/lib/auth/portalCnpjCredentials';
const cnpj='12345678000195',password='Chosen-Password-987!';
const rpc=vi.fn(),createUser=vi.fn();
const client={rpc,auth:{admin:{createUser}}} as unknown as SupabaseClient;
const handler=createPortalCnpjActivationHandler(client,{'Access-Control-Allow-Origin':'https://example.invalid'});
const request=(body:unknown={cnpj,initial_password:'1234',new_password:password},headers:Record<string,string>={})=>
 new Request('https://example.invalid/function',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
beforeEach(()=>{vi.clearAllMocks();rpc.mockImplementation(async name=>({data:name==='claim_portal_cnpj_enrollment_v1'?{ok:true,email:cnpj+'@cliente.agvlog.invalid'}:null,error:null}));createUser.mockResolvedValue({data:{user:{id:'synthetic'}},error:null});});
it('normalizes CNPJ without dropping arbitrary non-format characters',()=>{
 expect(normalizePortalCnpj('12.345.678/0001-95')).toBe(cnpj);expect(portalCnpjLoginEmail(cnpj)).toBe(cnpj+'@cliente.agvlog.invalid');
 expect(()=>normalizePortalCnpj('abc'+cnpj)).toThrow();expect(()=>normalizePortalCnpj('00000000000000')).toThrow();
});
it.each(['1234',cnpj,'1234567',' '.repeat(8),'é'.repeat(37)])('rejects invalid new password %s before reserving or creating Auth',async value=>{
 expect(()=>validatePortalNewPassword(value,cnpj)).toThrow();expect((await handler(request({cnpj,initial_password:'1234',new_password:value}))).status).toBe(400);expect(rpc).not.toHaveBeenCalled();expect(createUser).not.toHaveBeenCalled();
});
it('does not expose tokens, nonce, password or a session during bootstrap',async()=>{
 const response=await handler(request());expect(response.status).toBe(200);expect(await response.json()).toEqual({success:true});
 expect(createUser).toHaveBeenCalledWith(expect.objectContaining({email:cnpj+'@cliente.agvlog.invalid',password,email_confirm:true}));
 expect(rpc.mock.calls[1][0]).toBe('release_portal_cnpj_enrollment_v1');expect(rpc.mock.calls[1][1]._nonce).toBe(rpc.mock.calls[0][1]._nonce);
});
it('does not create an account when reservation was denied',async()=>{
 rpc.mockResolvedValue({data:{ok:false},error:null});expect((await handler(request())).status).toBe(400);expect(createUser).not.toHaveBeenCalled();
});
it('releases only its nonce after Auth validation failure and hides provider internals',async()=>{
 createUser.mockResolvedValue({data:{user:null},error:{message:'sensitive internal detail'}});
 const response=await handler(request());expect(response.status).toBe(400);expect(await response.text()).not.toContain('sensitive internal detail');expect(rpc.mock.calls.at(-1)?.[0]).toBe('release_portal_cnpj_enrollment_v1');
});
it('rejects foreign origins and oversized bodies before touching the database',async()=>{
 expect((await handler(request(undefined,{origin:'https://other.invalid'}))).status).toBe(403);
 expect((await handler(request({data:'x'.repeat(3000)}))).status).toBe(400);expect(rpc).not.toHaveBeenCalled();
});
it('rejects malformed JSON and invalid methods',async()=>{
 expect((await handler(new Request('https://example.invalid',{method:'POST',body:'{'}))).status).toBe(400);
 expect((await handler(new Request('https://example.invalid'))).status).toBe(405);
});

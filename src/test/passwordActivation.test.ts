import type {Session,SupabaseClient} from '@supabase/supabase-js';
import {expect,it,vi} from 'vitest';
import {passwordActivation} from '@/lib/auth/passwordActivation';
import {readPasswordLink} from '@/lib/auth/passwordLink';
import {createAppClient} from '@/integrations/supabase/createAppClient';

const session={access_token:'synthetic-staff-access',refresh_token:'synthetic-staff-refresh',user:{id:'staff',email:'staff@example.test'}} as Session;
function auth(){return {verifyOtp:vi.fn().mockResolvedValue({data:{user:session.user,session},error:null}),
  setSession:vi.fn().mockResolvedValue({data:{user:session.user,session},error:null}),
  getSession:vi.fn().mockResolvedValue({data:{session},error:null}),
  updateUser:vi.fn().mockResolvedValue({data:{user:session.user},error:null})};}
it('parses personal activation, legacy invite and expired links while ignoring unrelated application codes',()=>{
 expect(readPasswordLink('https://app.test/set-password#token_hash='+'a'.repeat(64)+'&type=invite')).toEqual({kind:'otp',token:'a'.repeat(64),type:'invite'});
 expect(readPasswordLink('https://app.test/#access_token=staff&refresh_token=refresh&type=recovery')).toMatchObject({kind:'session'});
 expect(readPasswordLink('https://app.test/set-password#error_code=otp_expired')).toEqual({kind:'error',code:'otp_expired'});
 expect(readPasswordLink('https://app.test/orders?code=123')).toEqual({kind:'none'});
 expect(readPasswordLink('https://app.test/set-password?type=invite#type=recovery&token_hash='+'a'.repeat(64))).toMatchObject({kind:'error'});
});
it('does not consume the invite on construction and updates only the bound private identity after submission',async()=>{
 const privateAuth=auth(),run=passwordActivation({kind:'otp',token:'synthetic-personal-token',type:'invite'},privateAuth as unknown as SupabaseClient['auth']);
 expect(privateAuth.verifyOtp).not.toHaveBeenCalled();expect(privateAuth.updateUser).not.toHaveBeenCalled();
 const result=await run('ColaboradorSeguro12');expect(result.user.id).toBe('staff');
 expect(privateAuth.updateUser).toHaveBeenCalledWith({password:'ColaboradorSeguro12'});
});
it('preserves verification on a failed password write and does not duplicate a completed update',async()=>{
 const privateAuth=auth(),run=passwordActivation({kind:'otp',token:'synthetic-personal-token',type:'invite'},privateAuth as unknown as SupabaseClient['auth']);
 privateAuth.updateUser.mockResolvedValueOnce({data:{user:null},error:new Error('Rede indisponível')});
 await expect(run('ColaboradorSeguro12')).rejects.toThrow('Rede indisponível');
 await Promise.all([run('ColaboradorSeguro12'),run('ColaboradorSeguro12')]);await run('ColaboradorSeguro12');
 expect(privateAuth.verifyOtp).toHaveBeenCalledTimes(1);expect(privateAuth.updateUser).toHaveBeenCalledTimes(2);
});
it('rejects an unrelated active session, expired links and driver identities before changing any password',async()=>{
 const privateAuth=auth();
 await expect(passwordActivation({kind:'error',code:'otp_expired'},privateAuth as unknown as SupabaseClient['auth'])('ColaboradorSeguro12')).rejects.toThrow();
 expect(privateAuth.updateUser).not.toHaveBeenCalled();
 privateAuth.verifyOtp.mockResolvedValueOnce({data:{user:null,session:null},error:new Error('Expired')});
 await expect(passwordActivation({kind:'otp',token:'expired',type:'invite'},privateAuth as unknown as SupabaseClient['auth'])('ColaboradorSeguro12')).rejects.toThrow('Expired');
 privateAuth.verifyOtp.mockResolvedValueOnce({data:{user:{...session.user,email:'driver@usuario.com'},session},error:null});
 await expect(passwordActivation({kind:'otp',token:'driver',type:'invite'},privateAuth as unknown as SupabaseClient['auth'])('ColaboradorSeguro12')).rejects.toThrow('motorista');
 privateAuth.getSession.mockResolvedValueOnce({data:{session:{...session,user:{...session.user,id:'another-user'}}},error:null});
 await expect(passwordActivation({kind:'otp',token:'changed',type:'invite'},privateAuth as unknown as SupabaseClient['auth'])('ColaboradorSeguro12')).rejects.toThrow('mudou');
 expect(privateAuth.updateUser).not.toHaveBeenCalled();
});
it('uses the real SDK with memory-only storage and sends the invitee token on the password request',async()=>{
 const uid='10000000-0000-4000-8000-000000000099',now=Math.floor(Date.now()/1000);
 const encode=(value:unknown)=>btoa(JSON.stringify(value)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
 // Synthetic protocol fixture; no real account or cryptographic verification.
 const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:uid,exp:now+3600,iat:now,aud:'authenticated',role:'authenticated'})+'.synthetic';
 const user={id:uid,email:'staff@example.test',aud:'authenticated',role:'authenticated',created_at:new Date().toISOString(),app_metadata:{provider:'email',providers:['email']},user_metadata:{}};
 const staffSession={access_token:token,refresh_token:'synthetic-refresh',expires_in:3600,expires_at:now+3600,token_type:'bearer',user};
 const sharedAdminStorage=JSON.stringify({access_token:'admin-session-unchanged',user:{id:'admin'}});
 localStorage.setItem('sb-project-auth-token',sharedAdminStorage);
 let memory:string|null=null;const requests:Array<{path:string;method:string;authorization:string|null}>=[];
 const upstream:typeof fetch=async(input,init)=>{
  const url=new URL(String(input)),method=init?.method||'GET',headers=new Headers(init?.headers);
  requests.push({path:url.pathname,method,authorization:headers.get('authorization')});
  return new Response(JSON.stringify(url.pathname.endsWith('/verify')?staffSession:user),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const client=createAppClient('https://project.test','synthetic-publishable-key',{storage:{getItem:()=>memory,setItem:(_key,value)=>{memory=value;},removeItem:()=>{memory=null;}},
  storageKey:'activation-native-sdk',detectSessionInUrl:false,autoRefreshToken:false,fetch:upstream});
 const run=passwordActivation({kind:'otp',token:'synthetic-invitation',type:'invite'},client.auth);
 const result=await run('ColaboradorSeguro12');expect(result.user.id).toBe(uid);
 expect(requests.filter(request=>request.method==='PUT')).toEqual([{path:'/auth/v1/user',method:'PUT',authorization:'Bearer '+token}]);
 expect(localStorage.getItem('sb-project-auth-token')).toBe(sharedAdminStorage);
 expect(memory).toContain('staff@example.test');await client.auth.stopAutoRefresh();localStorage.removeItem('sb-project-auth-token');
});

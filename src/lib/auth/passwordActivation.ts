import type {Session,SupabaseClient} from '@supabase/supabase-js';
import type {PasswordLink} from './passwordLink';
import {driverUsernameFromEmail} from './driverCredentials';

/** The private Auth client has memory-only storage: another open account cannot
 * become the target of this password update. Retry keeps a verified session. */
export function passwordActivation(link:PasswordLink,auth:SupabaseClient['auth']){
  let boundUser:string|undefined,completed:Session|undefined,inflight:Promise<Session>|undefined;
  const work=async(password:string)=>{
    if(completed)return completed;
    if(!boundUser){
      if(link.kind!=='otp'&&link.kind!=='session')throw new Error('Abra o link pessoal de ativação ou recuperação.');
      const result=link.kind==='otp'?await auth.verifyOtp({token_hash:link.token,type:link.type}):
        await auth.setSession({access_token:link.accessToken,refresh_token:link.refreshToken});
      if(result.error)throw result.error;
      if(!result.data.user||!result.data.session)throw new Error('A ativação não foi confirmada. Tente novamente.');
      if(driverUsernameFromEmail(result.data.user.email))throw new Error('O acesso do motorista é gerenciado pela empresa.');
      boundUser=result.data.user.id;
    }
    const before=await auth.getSession();
    if(before.error)throw before.error;
    if(before.data.session?.user.id!==boundUser)throw new Error('A sessão de ativação mudou. Abra novamente seu link pessoal.');
    const updated=await auth.updateUser({password});
    if(updated.error)throw updated.error;
    if(updated.data.user?.id!==boundUser)throw new Error('A senha não foi confirmada para este acesso.');
    const current=await auth.getSession();
    if(current.error)throw current.error;
    if(current.data.session?.user.id!==boundUser)throw new Error('A sessão de ativação não foi confirmada.');
    completed=current.data.session;return completed;
  };
  return (password:string)=>{
    inflight??=work(password).finally(()=>{inflight=undefined;});return inflight;
  };
}

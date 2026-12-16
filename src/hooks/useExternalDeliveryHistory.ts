import {useEffect,useMemo,useRef,useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {useAuth} from './useAuth';import {useTenant} from './useTenant';import {supabase} from '@/integrations/supabase/client';
import {readPendingExternalHistory,submitExternalHistory,type ExternalHistoryInput} from '@/lib/loads/externalHistory';
export function useExternalDeliveryHistory(){
 const {user}=useAuth(),{currentTenant}=useTenant(),client=useQueryClient();const tenant=currentTenant?.id,actor=user?.id;
 const [version,setVersion]=useState(0),[busy,setBusy]=useState(false);const running=useRef(false),alive=useRef(true),latest=useRef({tenant,actor});latest.current={tenant,actor};
 useEffect(()=>{alive.current=true;const refresh=()=>setVersion(v=>v+1);window.addEventListener('storage',refresh);return()=>{alive.current=false;window.removeEventListener('storage',refresh);};},[]);
 const recovery=useMemo(()=>{void version;try{return {pending:tenant&&actor?readPendingExternalHistory(localStorage,tenant,actor):[],error:''};}catch{return {pending:[],error:'Não foi possível conferir o histórico salvo. Preserve esta sessão e peça revisão.'};}},[tenant,actor,version]);
 const run=async(scope:string,input?:ExternalHistoryInput)=>{
  if(!tenant||!actor||running.current||recovery.error)throw new Error('Aguarde o envio e confira a sessão antes de continuar.');
  running.current=true;setBusy(true);
  try{const ack=await submitExternalHistory({storage:localStorage,uuid:()=>crypto.randomUUID(),assertScope:()=>{
   if(!alive.current||latest.current.tenant!==tenant||latest.current.actor!==actor)throw new Error('A sessão mudou. Recupere o pedido na empresa original.');
  },lock:(key,work)=>{if(!navigator.locks)throw new Error('Use um navegador atualizado.');return navigator.locks.request(key,work);},send:async payload=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
   try{return await supabase.rpc('create_external_delivery_history_v1' as never,{_payload:payload} as never).abortSignal(controller.signal);}finally{clearTimeout(timer);}
  }},tenant,actor,scope,input);
  await client.invalidateQueries({predicate:q=>['external_delivery_history_groups','pending_docs_count','pending_fiscal_docs','new_load_available_fiscal_docs','load_item_pull_fiscal_docs','unassigned_invoice_search'].includes(String(q.queryKey[0]))});return ack;
  }finally{running.current=false;if(alive.current){setBusy(false);setVersion(v=>v+1);}}
 };
 return {...recovery,isPending:busy,submit:(scope:string,input:ExternalHistoryInput)=>run(scope,input),recover:(scope:string)=>run(scope)};
}

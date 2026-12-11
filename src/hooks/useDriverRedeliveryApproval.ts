import {useEffect,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from './useAuth';import {useTenant} from './useTenant';
import {supabase} from '@/integrations/supabase/client';
import {invalidateCompositionQueries} from '@/lib/loads/compositionMutation';
import {approvalCommand,parseApprovalContext,parseApprovalResult,approvalMessage,type ApprovalCommand} from '@/lib/operationalEvents/redeliveryApproval';
const changed='agvlog:redelivery-approval-changed';
type Rpc= (name:string,args:Record<string,unknown>)=>{abortSignal:(signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>};
export function useDriverRedeliveryApproval(eventId:string){
  const {user}=useAuth();const {currentTenant,currentRole}=useTenant();const client=useQueryClient();
  const tenant=currentTenant?.id,actor=user?.id,allowed=!!tenant&&!!actor&&['owner','admin'].includes(currentRole??'');
  const scope=`${tenant}:${actor}:${eventId}`,key=`agvlog:redelivery-approval:v1:${scope}`;
  const latest=useRef(scope);latest.current=scope;
  const [busy,setBusy]=useState(false);const working=useRef<string|null>(null);const [,setRevision]=useState(0);
  useEffect(()=>{setBusy(false);},[scope]);
  useEffect(()=>{const refresh=()=>setRevision(n=>n+1);window.addEventListener('storage',refresh);window.addEventListener(changed,refresh);
    return()=>{window.removeEventListener('storage',refresh);window.removeEventListener(changed,refresh);};},[]);
  const assertScope=()=>{if(latest.current!==scope)throw new Error('A sessão mudou. Recupere a aprovação na empresa original.');};
  const read=()=>{const raw=localStorage.getItem(key);if(!raw)return null;const saved=JSON.parse(raw);
    if(saved.actor_id!==actor)throw new Error('Pedido salvo pertence a outra sessão.');const command=approvalCommand.parse(saved.command);
    if(command.tenant_id!==tenant||command.event_id!==eventId)throw new Error('Pedido salvo fora desta solicitação.');return command;};
  let pending:ApprovalCommand|null=null;let recoveryError:string|null=null;
  if(allowed)try{pending=read();}catch(error){recoveryError=approvalMessage(error);}
  const rpc=(supabase.rpc as unknown as Rpc).bind(supabase);
  const context=useQuery({queryKey:['driver_redelivery_approval',tenant,actor,eventId],enabled:allowed,retry:false,
    queryFn:async({signal})=>{const {data,error}=await rpc('get_driver_redelivery_approval_context_v1',{_tenant_id:tenant,_event_id:eventId}).abortSignal(signal);
      if(error)throw new Error(approvalMessage(error));return parseApprovalContext(data,tenant!,actor!,eventId);}});
  const submit=async(input?:Omit<ApprovalCommand,'tenant_id'|'event_id'|'request_id'>)=>{
    if(!allowed||working.current===scope)throw new Error('Aguarde a confirmação ou entre como administrador.');
    if(!navigator.locks)throw new Error('Use um navegador atualizado em conexão segura para autorizar reentregas.');
    working.current=scope;setBusy(true);
    try{return await navigator.locks.request(key,async()=>{
      assertScope();let command=read();
      if(!command){if(!input)throw new Error('Nenhum pedido pendente para recuperar.');
        command=approvalCommand.parse({...input,tenant_id:tenant,event_id:eventId,request_id:crypto.randomUUID()});
        localStorage.setItem(key,JSON.stringify({actor_id:actor,command}));window.dispatchEvent(new Event(changed));}
      const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),30000);
      try{const {data,error}=await rpc('approve_driver_redelivery_v1',{_payload:command}).abortSignal(controller.signal);
        if(error){const code=error&&typeof error==='object'&&'code'in error?String(error.code):'';
          if(/^(22|23)/.test(code)||['40001','42501','P0002'].includes(code)){assertScope();localStorage.removeItem(key);window.dispatchEvent(new Event(changed));}
          throw new Error(approvalMessage(error));}
        const result=parseApprovalResult(data,command,actor!);assertScope();localStorage.removeItem(key);window.dispatchEvent(new Event(changed));
        await Promise.allSettled([invalidateCompositionQueries(client),...['operational_events','operational_events_filtered','driver_occurrence_alerts','driver_occurrence_detail',
          'driver_redelivery_approval','driver_load_history','driver_completed_load_visibility'].map(name=>client.invalidateQueries({queryKey:[name]}))]);
        return result;
      }finally{clearTimeout(timer);}
    });}finally{if(working.current===scope)working.current=null;if(latest.current===scope)setBusy(false);}
  };
  return {allowed,context,pending,recoveryError,busy,submit};
}

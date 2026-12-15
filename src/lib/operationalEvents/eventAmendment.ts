import {z} from 'zod';
import {callOperatorEventRpc} from './operatorEventCommands';

const id=z.string().guid();
export const eventAmendmentSchema=z.object({version:z.literal(1),tenant_id:id,actor_id:id,request_id:id,event_id:id,
 revision:z.string().regex(/^[a-f0-9]{64}$/),event_type:z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),
 severity:z.enum(['low','medium','high','critical']),description:z.string().trim().min(5).max(4000),reason:z.string().trim().min(5).max(2000)}).strict();
export type EventAmendment=z.infer<typeof eventAmendmentSchema>;
const contextSchema=z.object({version:z.literal(1),tenant_id:id,actor_id:id,event_id:id,revision:z.string().regex(/^[a-f0-9]{64}$/),can_change_type:z.boolean(),
 event:z.object({id,tenant_id:id,event_type:z.string(),severity:z.string(),description:z.string().nullable(),load_id:id.nullable()}).passthrough(),
 documents:z.array(z.object({id,invoice_number:z.string().nullable()})),
 history:z.array(z.object({id,actor_id:id,reason:z.string(),created_at:z.string(),previous_description:z.string().nullable(),previous_type:z.string()}))});
export function parseEventEditContext(value:unknown,tenant:string,actor:string,event:string){
 const result=contextSchema.parse(value);
 if(result.tenant_id!==tenant||result.actor_id!==actor||result.event_id!==event||result.event.id!==event||result.event.tenant_id!==tenant)throw new Error('A ocorrência não corresponde à sessão atual.');
 return result;
}
export const eventAmendmentStorageKey=(tenant:string,actor:string,event:string)=>`agvlog:event-amendment:v1:${tenant}:${actor}:${event}`;
export function readEventAmendment(storage:Storage,tenant:string,actor:string,event:string){
 const raw=storage.getItem(eventAmendmentStorageKey(tenant,actor,event));if(!raw)return null;
 const value=eventAmendmentSchema.parse(JSON.parse(raw));
 if(value.tenant_id!==tenant||value.actor_id!==actor||value.event_id!==event)throw new Error('Pedido pendente incompatível. Preserve o registro e procure a operação.');
 return value;
}
export async function sendEventAmendment(payload:EventAmendment,storage:Storage,assertContext:()=>void){
 const value=eventAmendmentSchema.parse(payload);const key=eventAmendmentStorageKey(value.tenant_id,value.actor_id,value.event_id);
 const run=async()=>{
  assertContext();const previous=readEventAmendment(storage,value.tenant_id,value.actor_id,value.event_id);
  if(previous&&JSON.stringify(previous)!==JSON.stringify(value))throw new Error('Recupere a edição pendente antes de fazer outra alteração.');
  if(!previous)storage.setItem(key,JSON.stringify(value));
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),30000);
  try{
   const {data,error}=await callOperatorEventRpc('amend_operator_event_v1',{_payload:value},controller.signal);assertContext();
   if(error){
    const code=error&&typeof error==='object'&&'code' in error?String(error.code):'';
    if(!previous&&(/^(22|23)/.test(code)||['40001','42501','55000'].includes(code)))storage.removeItem(key);
    throw error;
   }
   const result=z.object({version:z.literal(1),tenant_id:id,actor_id:id,request_id:id,event_id:id,amendment_id:id,confirmed:z.literal(true)}).strict().parse(data);
   if(result.tenant_id!==value.tenant_id||result.actor_id!==value.actor_id||result.event_id!==value.event_id||result.request_id!==value.request_id)throw new Error('Confirmação incompatível. Recupere a mesma edição.');
   storage.removeItem(key);return result;
  }finally{clearTimeout(timer);}
 };
 if(!navigator.locks)throw new Error('Use um navegador atualizado em conexão segura para salvar a edição.');
 return navigator.locks.request(key,run);
}

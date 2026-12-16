import {z} from 'zod';
export const externalHistoryCommand=z.object({tenant_id:z.string().uuid(),request_id:z.string().uuid(),label:z.string().trim().min(1).max(2000),
 external_reference:z.string().trim().max(100).nullable(),document_ids:z.array(z.string().uuid()).min(1).max(10000).refine(ids=>new Set(ids).size===ids.length),confirmed_external_delivery:z.literal(true)}).strict();
export type ExternalHistoryCommand=z.infer<typeof externalHistoryCommand>;
export type ExternalHistoryInput=Omit<ExternalHistoryCommand,'tenant_id'|'request_id'>;
const pendingSchema=z.object({version:z.literal(1),tenant:z.string().uuid(),actor:z.string().uuid(),scope:z.string(),payload:externalHistoryCommand}).strict();
export type PendingExternalHistory=z.infer<typeof pendingSchema>;
const ackSchema=z.object({mode:z.literal('external_history'),group_id:z.string().uuid(),tenant_id:z.string().uuid(),actor_id:z.string().uuid(),
 request_id:z.string().uuid(),document_ids:z.array(z.string().uuid()),document_count:z.number().int().positive()}).strict();
const prefix=(tenant:string,actor:string)=>`agvlog:external-history:v1:${tenant}:${actor}:`;
const keyFor=(row:PendingExternalHistory)=>prefix(row.tenant,row.actor)+encodeURIComponent(row.scope);
export function readPendingExternalHistory(storage:Storage,tenant:string,actor:string){
 const rows:PendingExternalHistory[]=[];
 for(let n=0;n<storage.length;n++){const key=storage.key(n);if(!key?.startsWith(prefix(tenant,actor)))continue;
  const row=pendingSchema.parse(JSON.parse(storage.getItem(key)||'null'));
  if(row.tenant!==tenant||row.actor!==actor||row.payload.tenant_id!==tenant||keyFor(row)!==key)throw new Error('Histórico pendente incompatível com esta sessão. Preserve o pedido e peça revisão.');rows.push(row);
 }return rows;
}
export async function submitExternalHistory(deps:{storage:Storage;uuid:()=>string;assertScope:()=>void;
 lock:<T>(key:string,work:()=>Promise<T>)=>Promise<T>;send:(payload:ExternalHistoryCommand)=>PromiseLike<{data:unknown;error:unknown}>},
 tenant:string,actor:string,scope:string,input?:ExternalHistoryInput){
 const key=prefix(tenant,actor)+encodeURIComponent(scope);
 return deps.lock(key,async()=>{
  deps.assertScope();let row=readPendingExternalHistory(deps.storage,tenant,actor).find(r=>r.scope===scope);
  const recovering=!!row;
  if(row&&input)throw new Error('Recupere o histórico pendente antes de alterar a seleção.');
  if(!row){if(!input)throw new Error('Nenhum histórico pendente.');row=pendingSchema.parse({version:1,tenant,actor,scope,payload:{...input,tenant_id:tenant,request_id:deps.uuid()}});
   const encoded=JSON.stringify(row);deps.storage.setItem(key,encoded);if(deps.storage.getItem(key)!==encoded)throw new Error('Não foi possível preservar o pedido.');}
  const response=await deps.send(row.payload);deps.assertScope();
  if(response.error){const code=typeof response.error==='object'&&response.error!==null&&'code' in response.error?String(response.error.code):'';
   if(!recovering&&(/^(22|23)/.test(code)||['40001','42501','40P01','55P03'].includes(code)))deps.storage.removeItem(key);throw response.error;}
  const parsed=ackSchema.safeParse(response.data);if(!parsed.success)throw new Error('O servidor não confirmou o histórico. Recupere o mesmo pedido antes de repetir.');
  const ack=parsed.data,expected=[...row.payload.document_ids].sort();
  if(ack.tenant_id!==tenant||ack.actor_id!==actor||ack.request_id!==row.payload.request_id||ack.document_count!==expected.length
   ||JSON.stringify([...ack.document_ids].sort())!==JSON.stringify(expected))throw new Error('Confirmação incompatível. Recupere o mesmo pedido de histórico.');
  deps.storage.removeItem(key);return ack;
 });
}

import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { uploadSecureFile } from '@/lib/secureUpload';
const uuid=z.string().uuid();
export const photoSupplementContext=z.object({version:z.literal(1),tenant_id:uuid,actor_id:uuid,loads:z.array(z.object({
 id:uuid,load_number:z.string(),can_upload:z.boolean(),documents:z.array(z.object({id:uuid,invoice_number:z.string().nullable(),recipient:z.string().nullable(),status:z.string(),
 photos:z.array(z.object({id:uuid,path:z.string(),created_at:z.string()})).max(100)})).max(1000)})).max(100)});
export type PhotoContext=z.infer<typeof photoSupplementContext>;
export {photoDraftStore,type PhotoDraft} from './loadPhotoDraftStore';
import type {PhotoDraft} from './loadPhotoDraftStore';
const client=supabase as unknown as {rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>};
export async function getPhotoContext(tenant:string,actor:string,loadId?:string){const {data,error}=await client.rpc('get_driver_load_photo_supplements',{_tenant_id:tenant,_load_id:loadId});if(error)throw error;
 const parsed=photoSupplementContext.safeParse(data);if(!parsed.success)throw new Error('Não foi possível conferir a lista de fotos. Atualize o acesso.');const value=parsed.data;if(value.tenant_id!==tenant||value.actor_id!==actor||loadId&&value.loads.some(l=>l.id!==loadId))throw new Error('A consulta não corresponde à sessão atual.');return value;}
export async function registerPhotoDraft(row:PhotoDraft){const {data,error}=await client.rpc('register_driver_load_photo_supplement',{_payload:{tenant_id:row.tenantId,load_id:row.loadId,document_id:row.documentId,request_id:row.requestId,path:row.path}});if(error)throw error;return data;}
const ack=z.object({version:z.literal(1),tenant_id:uuid,actor_id:uuid,request_id:uuid,load_id:uuid,document_id:uuid,photo_id:uuid,path:z.string(),status:z.literal('confirmed'),delivery_outcomes_preserved:z.literal(true)});
export async function sendPhotoDraft(row:PhotoDraft,deps:{assertContext:()=>void;put:(r:PhotoDraft)=>Promise<void>;remove:(id:string)=>Promise<void>;upload:(r:PhotoDraft)=>Promise<string>;register:(r:PhotoDraft)=>Promise<unknown>}){
 deps.assertContext();let current=row;
 if(!current.path){const path=await deps.upload(current);deps.assertContext();const prefix=[row.tenantId,'load-photo-supplements',row.actorId,row.loadId,row.documentId,row.requestId,''].join('/');if(!path.startsWith(prefix)||path.includes('..'))throw new Error('O upload não corresponde à foto selecionada.');current={...row,path};await deps.put(current);}
 deps.assertContext();const parsed=ack.safeParse(await deps.register(current));if(!parsed.success)throw new Error('O servidor ainda não confirmou esta foto. O pedido foi preservado.');const result=parsed.data;deps.assertContext();
 if(result.tenant_id!==row.tenantId||result.actor_id!==row.actorId||result.load_id!==row.loadId||result.document_id!==row.documentId||result.request_id!==row.requestId||result.path!==current.path)throw new Error('O servidor ainda não confirmou esta foto. Tente reenviar o mesmo pedido.');
 await deps.remove(row.requestId);return result;
}
export const uploadPhotoDraft=(row:PhotoDraft)=>uploadSecureFile({tenantId:row.tenantId,bucket:'receipts',folder:['load-photo-supplements',row.actorId,row.loadId,row.documentId,row.requestId].join('/'),file:new File([row.blob],row.name,{type:row.type}),kind:'image'});

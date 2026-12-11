import {useEffect,useRef,useState} from 'react';
import {z} from 'zod';
import {Link} from 'react-router-dom';
import {useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';import {useTenant} from '@/hooks/useTenant';
import {Button} from '@/components/ui/button';import {Label} from '@/components/ui/label';import {Textarea} from '@/components/ui/textarea';
import {operationalEventError} from '@/lib/operationalEvents/operatorEventCommands';
const commandSchema=z.object({tenant_id:z.string().uuid(),load_id:z.string().uuid(),document_id:z.string().uuid(),request_id:z.string().uuid(),revision:z.string().regex(/^[a-f0-9]{64}$/),reason:z.string().trim().min(5).max(2000)}).strict();
const ackSchema=z.object({tenant_id:z.string().uuid(),actor_id:z.string().uuid(),load_id:z.string().uuid(),document_id:z.string().uuid(),request_id:z.string().uuid(),event_id:z.string().uuid(),status:z.literal('requested')}).strict();
type Command=z.infer<typeof commandSchema>;
type Rpc=(name:string,args:{_payload:Command})=>{abortSignal:(signal:AbortSignal)=>PromiseLike<{data:unknown;error:unknown}>};
export function OperationRedeliveryRequest({documentId,loadId,revision,onClose}:{documentId:string;loadId:string;revision:string;onClose:()=>void}){
 const {user}=useAuth();const {currentTenant,currentRole}=useTenant();const client=useQueryClient();
 const tenant=currentTenant?.id,actor=user?.id;const key=`agvlog:operation-redelivery:v1:${tenant}:${actor}:${loadId}:${documentId}`;
 const scope=useRef(key);scope.current=key;const busyRef=useRef(false);
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[event,setEvent]=useState<string|null>(null),[version,setVersion]=useState(0);
 useEffect(()=>{setReason('');setError(null);setEvent(null);},[key]);
 let pending:Command|null=null,storageError:string|null=null;
 try{const raw=localStorage.getItem(key);if(raw){const parsed=commandSchema.parse(JSON.parse(raw));if(parsed.tenant_id!==tenant||parsed.document_id!==documentId||parsed.load_id!==loadId)throw new Error('Pedido pendente incompatível com esta nota.');pending=parsed;}}
 catch{storageError='Não foi possível conferir o pedido salvo neste navegador. Não envie uma nova solicitação.';}
 void version;
 const allowed=['owner','admin','operator'].includes(currentRole??'');
 const submit=async()=>{
  if(busyRef.current||!tenant||!actor||!allowed||storageError)return;
  const expectedKey=key;const assertScope=()=>{if(scope.current!==expectedKey)throw new Error('A sessão ou empresa mudou. Volte à empresa original para recuperar o pedido.');};
  busyRef.current=true;setBusy(true);setError(null);
  try{
   if(!navigator.locks)throw new Error('Use um navegador atualizado para enviar com segurança.');
   await navigator.locks.request(key,async()=>{
    assertScope();const raw=localStorage.getItem(key);
    const command=commandSchema.parse(raw?JSON.parse(raw):{tenant_id:tenant,load_id:loadId,document_id:documentId,request_id:crypto.randomUUID(),revision,reason:reason.trim()});
    if(command.tenant_id!==tenant||command.load_id!==loadId||command.document_id!==documentId)throw new Error('Pedido incompatível com esta nota.');
    localStorage.setItem(key,JSON.stringify(command));setVersion(n=>n+1);
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
    let response:{data:unknown;error:unknown};
    try{response=await (supabase.rpc as unknown as Rpc)('request_operation_redelivery_v1',{_payload:command}).abortSignal(controller.signal);}
    finally{clearTimeout(timer);}
    assertScope();
    if(response.error){const code=(response.error as {code?:string}).code;if(code&&/^(22|23|40001|42501|P0002)/.test(code))localStorage.removeItem(key);throw response.error;}
    const ack=ackSchema.parse(response.data);
    if(ack.tenant_id!==tenant||ack.actor_id!==actor||ack.load_id!==loadId||ack.document_id!==documentId||ack.request_id!==command.request_id)throw new Error('Confirmação incompatível. Recupere o mesmo pedido.');
    localStorage.removeItem(key);setEvent(ack.event_id);
    await client.invalidateQueries({queryKey:['operational_events']});
    await client.invalidateQueries({queryKey:['driver-occurrence-alerts']});
   });
  }catch(failure){if(scope.current===expectedKey)setError(operationalEventError(failure));}
  finally{busyRef.current=false;if(scope.current===expectedKey){setBusy(false);setVersion(n=>n+1);}}
 };
 return <section aria-label="Solicitação pela operação" className="space-y-3 rounded-lg border p-3">
  <p>O motorista ainda não registrou a baixa. A operação pode solicitar a reentrega agora. O administrador confere a nota e autoriza sua liberação para uma nova carga.</p>
  {event?<><p role="status">Solicitação registrada. A nota permanece na carga até a autorização administrativa.</p><Button asChild><Link to={`/events?event=${event}`}>Abrir solicitação e autorização</Link></Button></>:<>
   <Label htmlFor="operation-redelivery-reason">Motivo da solicitação</Label><Textarea id="operation-redelivery-reason" value={pending?.reason??reason} disabled={busy||!!pending} maxLength={2000} onChange={e=>setReason(e.target.value)}/>
   {pending&&<p role="status">Há um pedido sem confirmação. Recupere o mesmo envio para evitar duplicidade.</p>}
   <Button disabled={!allowed||busy||!!storageError||(!pending&&reason.trim().length<5)} onClick={()=>void submit()}>{busy?'Registrando solicitação…':pending?'Recuperar solicitação':'Registrar solicitação pela operação'}</Button>
  </>}
  {(error||storageError)&&<p role="alert">{error||storageError}</p>}
  <Button variant="outline" disabled={busy} onClick={onClose}>Fechar</Button>
 </section>;
}

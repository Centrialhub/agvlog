import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/hooks/useAuth';
import {useTenant} from '@/hooks/useTenant';
import {useDriverChatContext,useDriverMessages} from '@/hooks/useDriverMessages';
import {useDriverChatSend} from '@/hooks/useDriverChatSend';
import {chatError,parseChatAck,type ChatCommand,type ChatContext} from '@/lib/driver/chatCommands';
import {CHAT_MESSAGE_CONFIRMED} from '@/lib/driver/chatOutbox';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {requestWithDeadline} from '@/lib/requestWithDeadline';
type ConversationTarget=({driverId:string;eventId?:never;agentId?:string}|{driverId?:never;eventId:string;agentId?:never})&{active?:boolean;compact?:boolean};
export function DriverConversation({driverId,eventId,agentId,active=true,compact=false}:ConversationTarget){
 const {currentTenant}=useTenant(),{user}=useAuth();return currentTenant&&user?<Conversation key={currentTenant.id+':'+user.id+':'+(eventId?'event:'+eventId:'driver:'+driverId)+':'+(agentId??'general')} driverId={driverId??null} eventId={eventId} agentId={agentId} active={active} compact={compact} actor={user.id}/>:<p>Entre e selecione a empresa.</p>;
}
export function EventConversation({eventId,compact=false}:{eventId:string;compact?:boolean}){return <DriverConversation eventId={eventId} compact={compact}/>;}
function Conversation({driverId,eventId,agentId,active,actor,compact}:{driverId:string|null;eventId?:string;agentId?:string;active:boolean;actor:string;compact:boolean}){
 const query=useDriverMessages(driverId,eventId,agentId),context=useDriverChatContext(driverId,eventId,agentId),send=useDriverChatSend(agentId&&driverId?{driverId,agentId}:undefined);
 const [text,setText]=useState(''),[message,setMessage]=useState(''),[preview,setPreview]=useState<ChatContext|null>(null),[invalidated,setInvalidated]=useState(false);
 const alive=useRef(true);
 const recovering=useRef<ChatCommand|null>(null);
 const history=useRef<HTMLDivElement>(null),stickToBottom=useRef(true);
 const [hasNew,setHasNew]=useState(false);
 const [refreshing,setRefreshing]=useState(false),[refreshError,setRefreshError]=useState('');
 const refreshLock=useRef(false);
 useEffect(()=>{const p=send.pending?.payload;if(p&&p.event_id===eventId&&p.agent_user_id===agentId&&(eventId||p.driver_id===driverId))recovering.current=p;},[send.pending,driverId,eventId,agentId]);
 useEffect(()=>{
  const confirmed=(event:Event)=>{const pending=recovering.current;if(!pending)return;
   try{parseChatAck((event as CustomEvent<unknown>).detail,pending);}catch{return;}
   recovering.current=null;setText(current=>current.trim()===pending.message?'':current);setInvalidated(false);setMessage('Mensagem registrada no servidor. Isso não confirma a leitura.');
  };
  window.addEventListener(CHAT_MESSAGE_CONFIRMED,confirmed);return()=>window.removeEventListener(CHAT_MESSAGE_CONFIRMED,confirmed);
 },[]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{if(!preview&&context.data)setPreview(context.data);},[context.data,preview]);
 const rows=query.error||context.error||refreshing||refreshError?[]:query.data?.pages.flatMap(p=>p.messages).slice().reverse()??[];
 const lastId=rows.at(-1)?.id;
 useEffect(()=>{if(!active||!lastId)return;const node=history.current;if(!node)return;
  if(stickToBottom.current){node.scrollTop=node.scrollHeight;setHasNew(false);}else setHasNew(true);
 },[lastId,active]);
 const changed=!!preview&&!!context.data&&preview.revision!==context.data.revision;
 const ownPending=!!send.pending&&send.pending.payload.event_id===eventId&&send.pending.payload.agent_user_id===agentId&&(!!eventId||send.pending.payload.driver_id===driverId);
 const disabled=send.isPending||!!send.pending||!!send.recoveryError||!!context.error||!preview?.can_send||changed||invalidated||refreshing||!!refreshError;
 const refresh=async()=>{
  if(refreshLock.current||send.isPending)return;
  refreshLock.current=true;setRefreshing(true);setRefreshError('');setMessage('');
  try{
   const next=await requestWithDeadline(()=>context.refetch({cancelRefetch:true}),15000);
   if(next.error)throw next.error;if(!next.data)throw new Error('Não foi possível confirmar o acesso à conversa.');
   if(!alive.current)return;
   setPreview(next.data);setInvalidated(false);
   const messages=await requestWithDeadline(()=>query.refetch({cancelRefetch:true}),15000);
   if(messages.error)throw messages.error;
   if(alive.current){
    const count=messages.data?.pages.reduce((total,page)=>total+page.messages.length,0)??0;
    setMessage(count?'Conversa atualizada.':eventId?'Conversa atualizada. Ainda não há mensagens nesta ocorrência.':'Conversa atualizada. Ainda não há mensagens.');
   }
  }catch(cause){if(alive.current){setInvalidated(true);setRefreshError('Não foi possível atualizar a conversa. '+chatError(cause));}}
  finally{refreshLock.current=false;if(alive.current)setRefreshing(false);}
 };
 const submit=async()=>{
  if(disabled||!text.trim()||!preview)return;const draft=text;setMessage('');
  try{await send.submit({driver_id:preview.driver_id,...(eventId?{event_id:eventId}:{}),...(agentId?{agent_user_id:agentId}:{}),expected_revision:preview.revision,message:text.trim()});if(alive.current){setText(current=>current===draft?'':current);setMessage('Mensagem registrada no servidor. Isso não confirma a leitura.');}}
  catch(cause){if(alive.current){setMessage(chatError(cause));setInvalidated(true);}}
 };
 return <section aria-label={eventId?'Conversa da ocorrência':'Conversa com motorista e operação'} className={compact?"flex flex-1 flex-col min-h-0 gap-2 overflow-hidden p-2":"flex flex-1 flex-col min-h-0 space-y-3 p-3"}>
  {eventId&&preview?<p className={compact?'line-clamp-2 text-xs text-muted-foreground':undefined}>{preview.audience==='operation'?'Conversa interna da operação — nenhum motorista recebe estas mensagens.':'Conversa da ocorrência com '+preview.driver_name+'. Mensagens anteriores a outra atribuição não são compartilhadas.'}</p>:null}
  {!compact&&agentId&&preview?<p className="text-sm">Conversa direta com {preview.sender_role==='driver'?preview.agent_name:preview.driver_name}. Apenas os participantes desta conversa têm acesso.</p>:null}
  {!compact&&<p className="text-xs text-muted-foreground">Atualização automática a cada 15 segundos e por eventos quando conectada.</p>}
  {query.live&&!query.error&&!context.error?<p role="status" className="text-xs text-muted-foreground">Conexão ao vivo ativa</p>:null}
  {context.error?<p role="alert">{chatError(context.error)}</p>:null}
  {preview&&!preview.can_send?<p role="alert">{agentId&&preview.agent_active===false?'Este atendente está indisponível. O histórico foi preservado.':'O motorista não possui um acesso ativo para receber mensagens.'}</p>:null}
  {changed||invalidated?<p role="alert">Confira o contexto atualizado antes de enviar.</p>:null}
  <Button size={compact?"sm":"default"} className={compact?"shrink-0 self-end":""} variant="outline" disabled={send.isPending||refreshing} onClick={()=>void refresh()}>{refreshing?'Atualizando conversa…':'Atualizar conversa'}</Button>
  {refreshError?<p role="alert" className="text-sm text-destructive">{refreshError}</p>:null}
  {query.isPending?<p role="status">Carregando mensagens...</p>:null}
  {query.error?<p role="alert">{chatError(query.error)}</p>:null}
  {query.hasNextPage?<Button variant="outline" disabled={query.isFetchingNextPage} onClick={()=>void query.fetchNextPage()}>Carregar mensagens anteriores</Button>:null}
  <div ref={history} role="log" tabIndex={0} aria-live="polite" aria-label="Histórico da conversa" className={compact?"flex-1 min-h-0 overflow-y-auto rounded-lg bg-muted/40 p-2 space-y-2":"flex-1 max-h-[55vh] min-h-48 overflow-y-auto space-y-2"}
   onScroll={()=>{const node=history.current;if(node){stickToBottom.current=node.scrollHeight-node.scrollTop-node.clientHeight<100;if(stickToBottom.current)setHasNew(false);}}}>
   {!query.isPending&&!query.error&&!context.error&&!refreshing&&!refreshError&&rows.length===0?<div><p>Nenhuma mensagem disponível nesta conversa.</p>{eventId&&<p className="text-xs text-muted-foreground">Aqui aparecem apenas mensagens desta ocorrência. A conversa geral fica no Chat com motoristas.</p>}</div>:null}
   {rows.map(row=><article key={row.id} className={'rounded-xl border p-3 '+(compact?'max-w-[90%] shadow-sm ':'')+(row.sender_id===actor?(compact?'ml-auto bg-emerald-50 text-slate-900':'bg-primary/10'):'bg-background')}>
    <p className="text-xs opacity-80">{row.verified_sender?(row.sender_id===actor?'Você':row.sender_name||'Participante'):'Registro anterior — identidade não verificada'} · {new Date(row.created_at).toLocaleString('pt-BR')}</p>
    <p className="whitespace-pre-wrap break-words">{row.message}</p>
    {row.has_legacy_attachment?<p className="text-xs">Anexo histórico aguardando validação de acesso pela operação.</p>:null}
   </article>)}
  </div>
  {hasNew?<Button type="button" variant="outline" onClick={()=>{const node=history.current;if(node)node.scrollTop=node.scrollHeight;stickToBottom.current=true;setHasNew(false);}}>Ver mensagens recentes</Button>:null}
  <form className={compact?"shrink-0 space-y-1 border-t bg-background pt-2":"space-y-2"} onSubmit={event=>{event.preventDefault();void submit();}}>
   <label htmlFor={'driver-chat-'+(eventId||driverId)+(agentId?'-'+agentId:'')} className={compact?"sr-only":""}>Mensagem</label><Textarea id={'driver-chat-'+(eventId||driverId)+(agentId?'-'+agentId:'')} placeholder="Digite sua mensagem…" rows={2} className={compact?"min-h-11 max-h-28 rounded-xl text-base":""} value={text} maxLength={4000} onChange={event=>setText(event.target.value)} disabled={send.isPending}
    onKeyDown={event=>{
     if(event.key!=='Enter'||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey||event.defaultPrevented
      ||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229||!window.matchMedia('(any-pointer: fine)').matches)return;
     event.preventDefault();if(!event.repeat)void submit();
    }}/>
   <p className="hidden text-xs text-muted-foreground [@media(any-pointer:fine)]:block">Enter envia · Shift + Enter quebra a linha.</p>
   {send.pending?<p role="alert">{ownPending?'Há uma mensagem desta conversa sem confirmação.':'Há um envio de outra conversa. Feche esta janela para usar o painel de recuperação.'}</p>:null}
   {ownPending?<Button type="button" disabled={send.isPending} onClick={()=>void send.recover().catch(cause=>{if(alive.current)setMessage(chatError(cause));})}>Recuperar envio desta conversa</Button>:null}
   {send.recoveryError?<p role="alert">{send.recoveryError}</p>:null}
   {message?<p role="status">{message}</p>:null}
   <Button className={compact?"w-full rounded-xl":""} type="submit" disabled={disabled||!text.trim()}>Enviar mensagem</Button>
  </form>
 </section>;
}

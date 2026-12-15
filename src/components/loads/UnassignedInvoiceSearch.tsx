import {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {useTenant} from '@/hooks/useTenant';
import {useAuth} from '@/hooks/useAuth';
import {useLoadDocumentChanges} from '@/hooks/useLoadDocumentChanges';
import {useSonnerToast} from '@/hooks/useSonnerToast';
import {searchUnassignedInvoices,UNASSIGNED_INVOICE_PAGE_SIZE} from '@/lib/loads/unassignedInvoiceSearch';
import {getErrorMessage} from '@/lib/errors';
import {DocumentChangeDialog} from './DocumentChangeDialog';
import {hasDocumentChangeConflict} from '@/lib/loads/documentChanges';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';

interface Props {targetLoadId:string;targetLoadNumber?:string;disabled:boolean;onBusyChange:(busy:boolean)=>void}
export function UnassignedInvoiceSearch(props:Props){
 const {currentTenant}=useTenant();const {user}=useAuth();
 if(!currentTenant||!user)return null;
 return <ScopedSearch key={`${currentTenant.id}:${user.id}`} {...props} tenant={currentTenant.id} actor={user.id}/>;
}
function ScopedSearch({targetLoadId,targetLoadNumber,disabled,onBusyChange,tenant,actor}:Props&{tenant:string;actor:string}){
 const [draft,setDraft]=useState('');const [number,setNumber]=useState('');const [page,setPage]=useState(1);const [message,setMessage]=useState<string|null>(null);
 const [inclusion,setInclusion]=useState<{loadId:string;loadNumber:string;documentId:string}|null>(null);
 const api=useLoadDocumentChanges();const toast=useSonnerToast();
 const busy=api.isPending||!!inclusion;
 useEffect(()=>{onBusyChange(busy);return()=>onBusyChange(false);},[busy,onBusyChange]);
 const query=useQuery({queryKey:['unassigned_invoice_search',tenant,actor,number,page],enabled:!!number,retry:false,
  queryFn:({signal})=>searchUnassignedInvoices(tenant,number,page,signal)});
 const valid=/^\d{1,20}$/.test(draft.trim());const pendingSearch=draft.trim()!==number;
 const blocked=disabled||api.isPending||!!api.recoveryError;
 const pages=Math.max(1,Math.ceil((query.data?.count||0)/UNASSIGNED_INVOICE_PAGE_SIZE));
 return <section aria-label="Pesquisar notas fiscais sem carga" className="space-y-3 rounded-lg border bg-background p-3">
  <form className="flex flex-wrap items-end gap-2" onSubmit={event=>{event.preventDefault();if(valid&&!api.isPending){setNumber(draft.trim());setPage(1);setMessage(null);if(draft.trim()===number&&page===1)void query.refetch();}}}>
   <div className="min-w-[220px] flex-1"><label htmlFor="unassigned-invoice-number" className="mb-1 block text-xs font-medium">Buscar nota fiscal sem carga pelo número da NF</label>
    <Input id="unassigned-invoice-number" type="search" inputMode="numeric" maxLength={20} value={draft} onChange={event=>setDraft(event.target.value)} placeholder="Digite o número exato da NF" disabled={api.isPending}/></div>
   <Button type="submit" variant="outline" disabled={!valid||api.isPending||query.isFetching}>Pesquisar NF</Button>
  </form>
  <p className="text-xs text-muted-foreground">Localize a NF sem carga e escolha a Carga Destino nos campos abaixo. A busca de cargas acima continua independente.</p>
  {hasDocumentChangeConflict(api.pending,[targetLoadId])&&<p className="text-xs text-amber-700">Esta carga tem uma alteração aguardando confirmação. Use Recuperar alteração no aviso acima antes de incluir nela; a pesquisa e outras cargas continuam disponíveis.</p>}
  {!number&&<p className="text-sm text-muted-foreground">Informe o número da NF para pesquisar no sistema.</p>}
  {number&&query.isFetching&&<p role="status">Pesquisando notas sem carga…</p>}
  {query.error&&<p role="alert">{getErrorMessage(query.error,'Não foi possível pesquisar as notas.')}</p>}
  {number&&!query.isFetching&&!query.error&&query.data&&<>
   <p className="text-xs">{query.data.count} nota(s) sem carga para a NF {number}.{!targetLoadId?' Selecione a Carga Destino abaixo para incluir.':` Destino: carga ${targetLoadNumber||targetLoadId}.`}</p>
   {pendingSearch&&<p className="text-xs text-muted-foreground">Clique em Pesquisar NF para confirmar o novo número digitado.</p>}
   {!query.data.rows.length&&<p className="text-sm text-muted-foreground">Nenhuma nota sem carga encontrada com esse número. Notas já vinculadas a uma carga não aparecem nesta pesquisa.</p>}
   <div className="space-y-2">{query.data.rows.map(note=><div key={note.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3">
    <div className="min-w-0 text-sm"><p className="font-semibold">NF {note.invoice_number} · Sem carga</p><p className="break-words">Fornecedor: {note.remitter||'Não informado'}{note.remitter_cnpj?` · ${note.remitter_cnpj}`:''}</p>
     <p className="break-words text-xs text-muted-foreground">Destinatário: {note.recipient||'Não informado'} · {[note.recipient_city,note.recipient_state].filter(Boolean).join('/')||'Cidade não informada'}</p>
     {hasDocumentChangeConflict(api.pending,[],[note.id])&&<p className="text-xs text-amber-700">Esta NF tem um pedido pendente. Recupere a alteração original antes de incluí-la novamente.</p>}</div>
    <Button variant="outline" disabled={blocked||pendingSearch||!targetLoadId||hasDocumentChangeConflict(api.pending,[targetLoadId],[note.id])} onClick={()=>{setMessage(null);setInclusion({loadId:targetLoadId,loadNumber:targetLoadNumber||targetLoadId,documentId:note.id});}}>Incluir na carga {targetLoadNumber||'de destino'}</Button>
   </div>)}</div>
   {pages>1&&<div className="flex items-center gap-2"><Button variant="outline" disabled={page<=1||api.isPending} onClick={()=>setPage(value=>value-1)}>Notas anteriores</Button><span className="text-xs">Página {page} de {pages}</span><Button variant="outline" disabled={page>=pages||api.isPending} onClick={()=>setPage(value=>value+1)}>Próximas notas</Button></div>}
  </>}
  {message&&<p role="status" className="text-sm">{message}</p>}
  {inclusion&&<DocumentChangeDialog api={api} loadId={inclusion.loadId} selection={{action:'attach',documentIds:[inclusion.documentId]}} onClose={()=>setInclusion(null)}
   onFailure={error=>toast.error(error)} onConfirmed={()=>{const text=`Nota incluída na carga ${inclusion.loadNumber}. Itens e totais atualizados.`;setMessage(text);toast.success(text);void query.refetch();}}/>}
 </section>;
}

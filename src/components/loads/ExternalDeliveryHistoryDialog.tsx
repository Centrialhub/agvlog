import {useState} from 'react';import {useQuery} from '@tanstack/react-query';import {z} from 'zod';
import {supabase} from '@/integrations/supabase/client';import {useTenant} from '@/hooks/useTenant';
import {useExternalDeliveryHistory} from '@/hooks/useExternalDeliveryHistory';import {getErrorMessage} from '@/lib/errors';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';import {Input} from '@/components/ui/input';import {Button} from '@/components/ui/button';
const document=z.object({id:z.string(),invoice_number:z.string().nullable(),remitter:z.string().nullable(),recipient:z.string().nullable(),recipient_city:z.string().nullable(),recipient_state:z.string().nullable()});
const groupsSchema=z.array(z.object({id:z.string(),label:z.string(),external_reference:z.string().nullable(),created_at:z.string(),documents_snapshot:z.array(document)}));
export function ExternalDeliveryHistoryDialog({open,onOpenChange}:{open:boolean;onOpenChange:(open:boolean)=>void}){
 const {currentTenant}=useTenant();const api=useExternalDeliveryHistory();const [error,setError]=useState('');const [search,setSearch]=useState(''),[selected,setSelected]=useState<string|null>(null);
 const query=useQuery({queryKey:['external_delivery_history_groups',currentTenant?.id],enabled:open&&!!currentTenant,retry:false,queryFn:async()=>{
  const {data,error}=await supabase.from('external_delivery_history_groups').select('id,label,external_reference,created_at,documents_snapshot').eq('tenant_id',currentTenant!.id).order('created_at',{ascending:false}).limit(100);
  if(error)throw error;return groupsSchema.parse(data);
 }});
 const group=query.data?.find(g=>g.id===selected),needle=search.trim().toLocaleLowerCase('pt-BR');
 return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto"><DialogHeader>
  <DialogTitle>Histórico externo</DialogTitle><DialogDescription>Notas declaradas como já entregues em outro sistema. Estes registros ficam no administrativo e não geram trabalho para o motorista.</DialogDescription></DialogHeader>
  {api.pending.map(row=><div key={row.scope} className="rounded border p-2 text-sm"><p>{row.payload.label} · {row.payload.document_ids.length} notas · envio sem confirmação.</p><Button disabled={api.isPending||!!api.error} onClick={()=>{setError('');void api.recover(row.scope).catch(failure=>setError(getErrorMessage(failure)));}}>Recuperar histórico pendente</Button></div>)}
  {(api.error||error)?<p role="alert">{api.error||error}</p>:null}
  {query.isPending?<p role="status">Consultando histórico…</p>:query.error?<p role="alert">Não foi possível consultar o histórico. <Button onClick={()=>void query.refetch()}>Tentar novamente</Button></p>:<>
   <Input aria-label="Buscar NF, cliente ou histórico" placeholder="Buscar NF, cliente ou identificação do histórico" value={search} onChange={e=>setSearch(e.target.value)}/>
   {!query.data?.length?<p>Nenhum histórico externo registrado. Use Agrupar NF-es e marque a opção de histórico externo.</p>:null}
   {group?<><Button variant="outline" onClick={()=>setSelected(null)}>Voltar aos históricos</Button><p className="font-semibold">{group.label} · {group.documents_snapshot.length} notas · {group.external_reference||'Sem referência externa'}</p>
    {group.documents_snapshot.filter(d=>!needle||[d.invoice_number,d.recipient,d.remitter].some(s=>s?.toLocaleLowerCase('pt-BR').includes(needle))).map(d=><div key={d.id} className="border-b py-2 text-sm"><strong>NF {d.invoice_number}</strong> · {d.remitter}<p>{d.recipient} · {[d.recipient_city,d.recipient_state].filter(Boolean).join('/')}</p></div>)}</>
   :query.data?.filter(g=>!needle||[g.label,g.external_reference,...g.documents_snapshot.flatMap(d=>[d.invoice_number,d.recipient,d.remitter])].some(s=>s?.toLocaleLowerCase('pt-BR').includes(needle))).map(g=><Button key={g.id} variant="outline" className="h-auto w-full justify-start whitespace-normal text-left" onClick={()=>setSelected(g.id)}>{g.label} · {g.documents_snapshot.length} notas{g.external_reference?` · ${g.external_reference}`:''}</Button>)}
  </>}
 </DialogContent></Dialog>;
}

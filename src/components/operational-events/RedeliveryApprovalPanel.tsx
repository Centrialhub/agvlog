import {useState} from 'react';
import {useDriverRedeliveryApproval} from '@/hooks/useDriverRedeliveryApproval';
import {approvalCommand,approvalMessage,type ApprovalReview} from '@/lib/operationalEvents/redeliveryApproval';
import {Button} from '@/components/ui/button';import {Input} from '@/components/ui/input';import {Textarea} from '@/components/ui/textarea';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {useToast} from '@/hooks/use-toast';
type Item={source_item_id:string;item_description:string;pallet_count:string;weight_kg:string;volume_m3:string};
export function RedeliveryApprovalPanel({eventId,onApproved}:{eventId:string;onApproved?:()=>void}){
  const api=useDriverRedeliveryApproval(eventId);const {toast}=useToast();
  const [open,setOpen]=useState(false),[review,setReview]=useState<ApprovalReview|null>(null),[items,setItems]=useState<Item[]>([]);
  const [reason,setReason]=useState('Autorizada nova programação conforme solicitação do motorista.');
  const [checked,setChecked]=useState(false),[error,setError]=useState<string|null>(null);
  if(!api.allowed)return null;
  const refreshReview=()=>{
    const c=api.context.data;if(!c||c.approved||!c.can_approve)return;
    setReview(c);setChecked(false);setError(null);
    setItems((c.items??[]).map(item=>({source_item_id:item.id,item_description:item.item_description??'',
      pallet_count:item.remaining_quantity===item.quantity?String(item.pallet_count):'',
      weight_kg:item.remaining_quantity===item.quantity&&item.weight_kg!==null?String(item.weight_kg):'',
      volume_m3:item.remaining_quantity===item.quantity&&item.volume_m3!==null?String(item.volume_m3):''})));
    setOpen(true);
  };
  const input={revision:review?.revision??'',reason:reason.trim(),confirmed_not_delivered:true as const,
    items:items.map(item=>({...item,pallet_count:Number(item.pallet_count),weight_kg:Number(item.weight_kg),volume_m3:Number(item.volume_m3)}))};
  const changed=!!review&&(!api.context.data||api.context.data.approved||api.context.data.revision!==review.revision);
  const valid=!!review&&checked&&!changed&&items.every(item=>item.pallet_count!==''&&item.weight_kg!==''&&item.volume_m3!=='')
    &&approvalCommand.omit({tenant_id:true,event_id:true,request_id:true}).safeParse(input).success;
  const submit=async(recover=false)=>{setError(null);try{
    await api.submit(recover?undefined:input);setOpen(false);setReview(null);
    toast({title:'Reentrega autorizada',description:'Nota disponível em Agrupar NF-es para a próxima carga. Entrará no romaneio da nova carga.'});
    onApproved?.();
  }catch(failure){setError(approvalMessage(failure));}};
  const context=api.context.data;
  return <section aria-label="Autorização da reentrega" className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
    <h3 className="font-semibold text-sm">Autorização da reentrega</h3>
    <p className="text-xs">Ao autorizar, a nota ou o saldo não entregue volta para Agrupar NF-es. A operação escolhe a carga da próxima semana; a tentativa anterior permanece no histórico.</p>
    {api.context.isPending&&<p role="status">Conferindo a nota...</p>}
    {api.context.error&&<p role="alert">{approvalMessage(api.context.error)}</p>}
    {context?.approved&&<p role="status">Autorizada. A nota foi liberada para nova programação.</p>}
    {context&&!context.approved&&!context.can_approve&&<p role="alert">{approvalMessage(new Error(context.blocking_reason??''))}</p>}
    {api.recoveryError&&<p role="alert">{api.recoveryError}</p>}
    {api.pending?<Button disabled={api.busy||!!api.recoveryError} onClick={()=>void submit(true)}>Recuperar autorização pendente</Button>
      :context&&!context.approved&&context.can_approve&&<Button disabled={api.busy||api.context.isFetching||!!api.recoveryError} onClick={refreshReview}>Autorizar reentrega</Button>}
    <Button variant="ghost" size="sm" disabled={api.busy} onClick={()=>void api.context.refetch()}>Atualizar conferência</Button>
    {!open&&error&&<p role="alert">{error}</p>}
    <Dialog open={open} onOpenChange={value=>{if(!api.busy)setOpen(value);}}><DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Autorizar reentrega da NF {review?.invoice_number??'selecionada'}</DialogTitle>
        <DialogDescription>Libera a nota para uma nova carga e encerra a solicitação. Não cria carga nem emite documento fiscal automaticamente.</DialogDescription></DialogHeader>
      {review?.mode==='whole_document'&&<p className="text-sm">Esta nota ainda não tem baixa final. Sua confirmação registra administrativamente que ela não foi entregue e libera uma nova tentativa, preservando o histórico.</p>}
      {items.map((item,index)=><fieldset key={item.source_item_id} disabled={api.busy||!!api.pending} className="space-y-2 rounded border p-2">
        <legend>Saldo a reentregar: {review?.items?.[index]?.remaining_quantity}</legend>
        <label className="block text-sm">Produto<Input value={item.item_description} maxLength={2000} onChange={e=>setItems(rows=>rows.map((row,n)=>n===index?{...row,item_description:e.target.value}:row))}/></label>
        {(['pallet_count','weight_kg','volume_m3'] as const).map(field=><label key={field} className="block text-sm">{({pallet_count:'Paletes',weight_kg:'Peso (kg)',volume_m3:'Volume (m³)'})[field]}
          <Input type="number" min="0" step={field==='pallet_count'?'1':'any'} value={item[field]} onChange={e=>setItems(rows=>rows.map((row,n)=>n===index?{...row,[field]:e.target.value}:row))}/></label>)}
      </fieldset>)}
      <label className="block text-sm">Justificativa<Textarea value={reason} maxLength={2000} disabled={api.busy||!!api.pending} onChange={e=>setReason(e.target.value)}/></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={checked} disabled={api.busy||!!api.pending} onChange={e=>setChecked(e.target.checked)}/>
        {review?.mode==='whole_document'?'Confirmo que esta nota não foi entregue e conferi o saldo para a próxima carga.':'Conferi que somente o saldo listado deve voltar para a próxima carga.'}</label>
      {changed&&<p role="alert">A nota mudou. Feche esta revisão e atualize a conferência antes de autorizar.</p>}
      {error&&<p role="alert">{error}</p>}
      <Button disabled={!valid||api.busy||api.context.isFetching||!!api.pending||!!api.recoveryError} onClick={()=>void submit()}>Confirmar autorização e liberar nota</Button>
    </DialogContent></Dialog>
  </section>;
}

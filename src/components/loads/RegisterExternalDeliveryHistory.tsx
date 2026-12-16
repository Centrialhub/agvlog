import {useState} from 'react';import {useExternalDeliveryHistory} from '@/hooks/useExternalDeliveryHistory';import {getErrorMessage} from '@/lib/errors';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';import {Button} from '@/components/ui/button';import {Input} from '@/components/ui/input';import {Label} from '@/components/ui/label';
export function RegisterExternalDeliveryHistory({documentIds,onClose,onRegistered}:{documentIds:string[];onClose:()=>void;onRegistered:()=>void}){
 const api=useExternalDeliveryHistory();const [label,setLabel]=useState('Entregas realizadas em outro sistema'),[reference,setReference]=useState(''),[confirmed,setConfirmed]=useState(false),[error,setError]=useState('');
 const pending=api.pending[0];
 const submit=async()=>{setError('');try{if(pending)await api.recover(pending.scope);else await api.submit('registro',{label:label.trim(),external_reference:reference.trim()||null,document_ids:documentIds,confirmed_external_delivery:true});onRegistered();}catch(failure){setError(getErrorMessage(failure,'Envio sem confirmação. Recupere o mesmo histórico antes de repetir.'));}};
 return <Dialog open onOpenChange={open=>{if(!open&&!api.isPending)onClose();}}><DialogContent><DialogHeader>
  <DialogTitle>Registrar histórico externo</DialogTitle><DialogDescription>{pending?.payload.document_ids.length??documentIds.length} notas em um único agrupamento administrativo. Não cria carga ativa, viagem, baixa ou comprovante no aplicativo. Motorista e veículo selecionados na tela anterior não serão utilizados.</DialogDescription></DialogHeader>
  <Label htmlFor="external-history-label">Identificação do histórico</Label><Input id="external-history-label" value={pending?.payload.label??label} maxLength={2000} disabled={api.isPending||!!pending} onChange={e=>setLabel(e.target.value)}/>
  <Label htmlFor="external-history-reference">Número da carga no outro sistema (opcional)</Label><Input id="external-history-reference" value={pending?.payload.external_reference??reference} maxLength={100} disabled={api.isPending||!!pending} onChange={e=>setReference(e.target.value)}/>
  <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed||!!pending} disabled={api.isPending||!!pending} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo que todas estas notas já foram entregues em outro sistema e devem ficar somente no histórico administrativo.</label>
  <p className="text-sm">Depois do registro, consulte as notas em Cargas → Histórico externo. Elas deixam a lista de notas pendentes para novas cargas.</p>
  {pending?<p role="status">Há um envio sem confirmação. Será recuperado o mesmo pedido, com a seleção original.</p>:null}
  {(api.error||error)?<p role="alert">{api.error||error}</p>:null}
  <Button disabled={api.isPending||!!api.error||(!pending&&(!confirmed||!label.trim()||documentIds.length===0))} onClick={()=>void submit()}>{api.isPending?'Registrando…':pending?'Recuperar histórico pendente':'Registrar histórico'}</Button>
 </DialogContent></Dialog>;
}

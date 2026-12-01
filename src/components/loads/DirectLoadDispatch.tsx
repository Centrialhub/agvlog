import {useEffect,useRef,useState} from 'react';
import {Send} from 'lucide-react';
import type {Load} from '@/hooks/useLoads';
import type {LoadItem} from '@/hooks/useLoadItems';
import {useTenant} from '@/hooks/useTenant';
import {useAuth} from '@/hooks/useAuth';
import {useDispatchRoutePlan} from '@/hooks/route-planning/useDispatchRoutePlan';
import {prepareLoadDispatch,assertLoadDispatchDraftCurrent} from '@/lib/route-planning/loadDispatchPreparation';
import {getErrorMessage} from '@/lib/errors';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';

interface Props {load:Load;disabled:boolean;refresh:()=>Promise<{load:Load;items:LoadItem[]}>;onConfirmed:()=>void}
export function DirectLoadDispatch({load,disabled,refresh,onConfirmed}:Props){
 const {currentTenant}=useTenant();const {user}=useAuth();const dispatch=useDispatchRoutePlan();
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const scope=`${currentTenant?.id}:${user?.id}:${load.id}`;const latest=useRef(scope);latest.current=scope;
 const controller=useRef<AbortController|null>(null);const sending=useRef(false);
 useEffect(()=>{setOpen(false);setError('');setBusy(false);return()=>controller.current?.abort();},[scope]);
 async function confirmDispatch(){
  if(sending.current||!currentTenant||!user)return;
  sending.current=true;setBusy(true);setError('');const context=scope,abort=new AbortController();controller.current=abort;
  try{
   const fresh=await refresh();abort.signal.throwIfAborted();
   if(latest.current!==context)throw new Error('A sessão ou empresa mudou. Atualize antes de despachar.');
   if(fresh.load.driver_id!==load.driver_id||fresh.load.vehicle_id!==load.vehicle_id)
    throw new Error('Motorista ou veículo foi alterado. Feche a confirmação e confira os dados atualizados.');
   if(!fresh.load.driver_id||!fresh.load.vehicle_id)throw new Error('Preencha e salve motorista e placa na carga antes de despachar.');
   if(fresh.load.trip_id||!['ready','loaded','loading'].includes(fresh.load.status))throw new Error('A situação da carga mudou. Atualize a página antes de despachar.');
   const plan=await prepareLoadDispatch(currentTenant.id,fresh.load,fresh.items,abort.signal,undefined,{direct:true});
   await assertLoadDispatchDraftCurrent(currentTenant.id,plan);abort.signal.throwIfAborted();
   if(latest.current!==context)return;
   await dispatch.dispatchRoute({attempt_scope:`load:${load.id}`,driver_id:fresh.load.driver_id,vehicle_id:fresh.load.vehicle_id,
    load_ids:[load.id],route_name:plan.name,planned_start_at:plan.plannedStart||new Date().toISOString(),
    planning_draft_id:plan.draftId||null,stops:plan.stops});
   if(latest.current===context){setOpen(false);onConfirmed();}
  }catch(failure){if(latest.current===context&&!abort.signal.aborted)setError(getErrorMessage(failure,'Não foi possível confirmar o despacho.'));}
  finally{sending.current=false;if(latest.current===context)setBusy(false);}
 }
 const assigned=!!load.driver_id&&!!load.vehicle_id;
 return <><Button size="sm" disabled={disabled||busy} onClick={()=>{setError('');setOpen(true);}}><Send className="mr-1 h-3 w-3"/>Despachar</Button>
  <Dialog open={open} onOpenChange={value=>{if(!busy)setOpen(value);}}><DialogContent className="max-w-md">
   <DialogHeader><DialogTitle>Despachar carga {load.load_number}?</DialogTitle>
    <DialogDescription>Confirme o envio ao motorista já informado na carga. As notas e as paradas serão organizadas automaticamente.</DialogDescription></DialogHeader>
   <div className="space-y-3 text-sm"><p><strong>Motorista:</strong> {load.drivers?.name||'Confira o motorista salvo na carga'}</p>
    <p><strong>Placa:</strong> {load.vehicles?.plate||'Confira a placa salva na carga'}</p>
    <p>Os endereços das notas serão utilizados. Pontos sem localização verificada ficarão pendentes de confirmação em campo, sem impedir o despacho.</p>
    {!assigned?<p role="alert">Preencha e salve motorista e placa na carga antes de despachar.</p>:null}
    {error?<p role="alert" className="text-destructive">{error}</p>:null}
    {busy?<p role="status">Preparando as notas e confirmando o despacho…</p>:null}
    <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</Button>
     <Button disabled={busy||!assigned} onClick={()=>void confirmDispatch()}>{busy?'Despachando…':'Sim, despachar'}</Button></div>
   </div>
  </DialogContent></Dialog></>;
}

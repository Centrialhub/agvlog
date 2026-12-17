import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useDeleteLoad,type Load} from '@/hooks/useLoads';
import {useLoadDocumentChanges} from '@/hooks/useLoadDocumentChanges';
import {useSonnerToast} from '@/hooks/useSonnerToast';
import {DocumentChangeRecoveryPanel} from './DocumentChangeRecoveryPanel';
import LoadAggregateRecoveryAlert from './LoadAggregateRecoveryAlert';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {getErrorMessage} from '@/lib/errors';

export function LoadRemovalAction({load,documentIds}:{load:Load;documentIds:string[]}){
 const [open,setOpen]=useState(false),[error,setError]=useState<string|null>(null);
 const documents=useLoadDocumentChanges(),deletion=useDeleteLoad(),navigate=useNavigate(),toast=useSonnerToast();
 const blocked=documents.isPending||documents.pending.length>0||!!documents.recoveryError||deletion.isPending;
 return <>
  <Button variant="outline" size="sm" disabled={blocked} onClick={()=>{setError(null);setOpen(true);}}>Excluir carga / Liberar notas</Button>
  <Dialog open={open} onOpenChange={value=>{if(!blocked)setOpen(value);}}>
   <DialogContent><DialogHeader><DialogTitle>Excluir carga {load.load_number}</DialogTitle>
    <DialogDescription>A carga sairá da operação e {documentIds.length?'todas as '+new Set(documentIds).size+' notas ficarão disponíveis':'as notas vinculadas ficarão disponíveis'} para nova roteirização. O histórico e os documentos fiscais serão preservados.</DialogDescription>
   </DialogHeader>
   {load.on_hold?<p role="note">Ao confirmar, esta carga em espera também será encerrada e suas notas serão liberadas.</p>:null}
   <DocumentChangeRecoveryPanel/><LoadAggregateRecoveryAlert loadId={load.id}/>
   {error?<p role="alert">{error}</p>:null}
   <Button variant="destructive" disabled={blocked} onClick={async()=>{
    setError(null);try{await deletion.mutateAsync({id:load.id,expectedVersion:load.version,reason:'Excluir carga não despachada e liberar todas as notas para nova roteirização.'});
     toast.success('Carga retirada da operação. Notas disponíveis para nova roteirização.');navigate('/loads');
    }catch(failure){setError(getErrorMessage(failure));}
   }}>Confirmar exclusão e liberar notas</Button>
   </DialogContent>
  </Dialog>
 </>;
}

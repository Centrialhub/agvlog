import {useOperationDocumentContext} from '@/hooks/useOperationDocumentOutcomes';
import {Button} from '@/components/ui/button';
import {getErrorMessage} from '@/lib/errors';
import {OperationRedeliveryRequest} from './OperationRedeliveryRequest';

// A note in a load without a trip is a planning change, not a driver outcome.
// The existing composition writer still validates the current graph on submit.
export function AdministrativeRedeliveryAction({documentId,loadId,revision,onClose,onPlanningRelease}:{
 documentId:string;loadId:string;revision:string;onClose:()=>void;onPlanningRelease:()=>void;
}){
 const context=useOperationDocumentContext(loadId,documentId);
 if(context.isPending)return <p role="status">Conferindo a programação da nota…</p>;
 if(context.error)return <div role="alert"><p>{getErrorMessage(context.error,'Não foi possível conferir a nota.')}</p>
  <Button variant="outline" onClick={()=>void context.refetch()}>Atualizar conferência da nota</Button></div>;
 const data=context.data;
 if(data&&data.trip_id===null&&data.current_outcome_id===null&&data.stops.length===0){
  return <section aria-label="Liberação administrativa" className="space-y-3 rounded-lg border p-3">
   <p>Esta carga ainda não tem viagem cadastrada. Libere a nota para nova programação pela operação, sem depender do aplicativo do motorista.</p>
   <p className="text-sm">A retirada exige um motivo e fica registrada no histórico. Não registra uma entrega nem uma tentativa que não aconteceu.</p>
   <Button disabled={context.isFetching} onClick={onPlanningRelease}>Liberar nota para nova programação</Button>
   <Button variant="outline" onClick={onClose}>Fechar</Button>
  </section>;
 }
 return <OperationRedeliveryRequest documentId={documentId} loadId={loadId} revision={revision} onClose={onClose}/>;
}

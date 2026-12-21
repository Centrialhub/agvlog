import {useLoadDocumentChanges} from '@/hooks/useLoadDocumentChanges';
import {DocumentChangeDialog} from './DocumentChangeDialog';

export function PlanningRedeliveryRelease({documentId,loadId,onClose,onConfirmed}:{
 documentId:string;loadId:string;onClose:()=>void;onConfirmed:()=>void;
}){
 const api=useLoadDocumentChanges();
 return <DocumentChangeDialog api={api} loadId={loadId} selection={{action:'detach',documentIds:[documentId]}}
  onClose={onClose} onFailure={()=>undefined} onConfirmed={()=>onConfirmed()}/>;
}

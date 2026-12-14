import type {DriverDeliveryOfflineDraft} from './driverDeliveryOfflineStore';
import {deliveryAutomaticUploadRetryAt} from './driverDeliveryUploadRecovery';

export function pendingDeliveryReplayState(remaining:DriverDeliveryOfflineDraft[],automatic:boolean,quotaRetryAt=0){
 const deadline=(draft:DriverDeliveryOfflineDraft)=>{
  const at=automatic?deliveryAutomaticUploadRetryAt(draft):null;return at===null?null:Math.max(at,quotaRetryAt);
 };
 return {
  pending:remaining.length,
  needsAttention:remaining.filter(draft=>draft.state==='needs_attention').length,
  automaticRetryCount:remaining.filter(draft=>draft.state==='needs_attention'&&deadline(draft)!==null).length,
  pendingStopIds:[...new Set(remaining.map(draft=>draft.stopId))],
  nextRetryAt:remaining.reduce<number|null>((next,draft)=>{
   const at=deadline(draft)??(draft.state==='needs_attention'?null:draft.synchronization?.retry?.nextAttemptAt);
   return at!=null&&at>Date.now()&&(next===null||at<next)?at:next;
  },quotaRetryAt>Date.now()?quotaRetryAt:null),
 };
}

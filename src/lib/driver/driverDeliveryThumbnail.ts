import type {DriverDeliveryOfflineDraft} from './driverDeliveryOfflineStore';
import {DELIVERY_MAX_ATTEMPTS} from './driverDeliveryRetryPolicy';
export function canCompleteWithoutFailedThumbnail(draft:DriverDeliveryOfflineDraft):boolean{
 const sync=draft.synchronization,ledger=sync?.uploads??[];
 return draft.state==='needs_attention'&&draft.attention?.kind==='upload_failure'&&draft.attention.slot==='receipt:thumbnail'
  &&!!draft.receiptScan?.original&&!!draft.receiptScan.processed&&!!draft.receiptScan.thumbnail&&!sync?.preparedDetails
  &&(sync?.retry?.nextAttemptAt==null||sync.retry.nextAttemptAt<=Date.now())&&(sync?.retry?.attempts??0)<DELIVERY_MAX_ATTEMPTS
  &&['receipt:original','receipt:processed'].every(slot=>ledger.some(entry=>entry.slot===slot&&entry.state==='uploaded'&&!!entry.path))
  &&ledger.every(entry=>entry.slot==='receipt:thumbnail'||entry.state==='uploaded'&&!!entry.path);
}

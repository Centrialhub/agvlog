import type {DriverDeliveryOfflineDraft} from './driverDeliveryOfflineStore';
import {DELIVERY_MAX_ATTEMPTS,deliveryRetryReady} from './driverDeliveryRetryPolicy';

/** Explicit retry preserves the command, its failure history and every evidence byte. */
export function canRecoverDeliveryUpload(draft:DriverDeliveryOfflineDraft):boolean{
 const attention=draft.attention,retry=draft.synchronization?.retry;
 if(!['needs_attention','queued'].includes(draft.state??'')||attention?.kind!=='upload_failure'||!retry
  ||retry.attempts>=DELIVERY_MAX_ATTEMPTS||!deliveryRetryReady(retry))return false;
 const status=retry.lastStatus;
 if(status!==null&&status!==408&&status!==425&&status<500)return false;
 if(attention.actualSha256!==null)return false;
 const codes=[attention.code,retry.lastCode].filter((code):code is string=>code!==null);
 const transient=new Set(['request_timeout','408','425','500','502','503','504','fetch_failed','network_error']);
 if(codes.some(code=>!transient.has(code)))return false;
 return codes.length>0||/Tempo esgotado sem confirmação|Failed to fetch|NetworkError|network request failed/i.test(attention.message);
}

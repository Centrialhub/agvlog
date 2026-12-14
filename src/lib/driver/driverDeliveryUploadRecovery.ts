import type {DriverDeliveryOfflineDraft} from './driverDeliveryOfflineStore';
import {DELIVERY_MAX_ATTEMPTS,DELIVERY_QUOTA_WAIT_MS,deliveryRetryReady} from './driverDeliveryRetryPolicy';

/** Older terminal 429 records lost nextAttemptAt; the deployed gateway uses a 60s actor window. */
export function deliveryUploadQuotaRetryAt(draft:DriverDeliveryOfflineDraft):number|null{
 const retry=draft.synchronization?.retry;
 if(retry?.lastStatus!==429)return null;
 if(retry.nextAttemptAt!==null)return retry.nextAttemptAt;
 const recordedAt=Date.parse(draft.attention?.recordedAt??'');
 return Number.isFinite(recordedAt)?recordedAt+DELIVERY_QUOTA_WAIT_MS:null;
}

/** Explicit retry preserves the command, its failure history and every evidence byte. */
export function canRecoverDeliveryUpload(draft:DriverDeliveryOfflineDraft,now=Date.now()):boolean{
 const attention=draft.attention,retry=draft.synchronization?.retry;
 if(!['needs_attention','queued'].includes(draft.state??'')||attention?.kind!=='upload_failure'||!retry
  ||retry.attempts>=DELIVERY_MAX_ATTEMPTS||!deliveryRetryReady(retry,now))return false;
 const status=retry.lastStatus;
 if(status!==null&&status!==408&&status!==425&&status!==429&&status<500)return false;
 if(attention.actualSha256!==null)return false;
 const codes=[attention.code,retry.lastCode].filter((code):code is string=>code!==null);
 if(status===429){
  const at=deliveryUploadQuotaRetryAt(draft);
  return at!==null&&at<=now&&codes.every(code=>code==='429'||code==='upload_rate_limited');
 }
 const transient=new Set(['request_timeout','408','425','500','502','503','504','fetch_failed','network_error','storage_unavailable','upload_gateway_not_configured','edge_relay_error',
  // The same immutable RPC may be retried after a database/pool outage.
  // CAS, authorization, validation and integrity errors are deliberately excluded.
  '57014','55P03','40P01','53300','57P03','PGRST000','PGRST001','PGRST002','PGRST003']);
 if(codes.some(code=>!transient.has(code)))return false;
 const legacyUnclassified=status===null&&codes.length===0&&Number.isFinite(Date.parse(attention.recordedAt))
  &&attention.message==='O upload seguro falhou. Tente novamente ou acione o suporte.';
 // Explicit recovery only: the server still rechecks identity, authorization and hashes.
 return legacyUnclassified||codes.length>0||/Tempo esgotado sem confirmação|Failed to fetch|NetworkError|network request failed/i.test(attention.message);
}

/** A timeout is uncertain transport, not a document conflict. Never erase its history. */
export function deliveryTimeoutRetryAt(draft:DriverDeliveryOfflineDraft,now=Date.now()):number|null{
 const attention=draft.attention,retry=draft.synchronization?.retry;
 if(!attention||!retry||retry.lastStatus!==null&&retry.lastStatus!==408)return null;
 if(attention.code!=='request_timeout'&&attention.code!=='408'
  &&!(attention.code===null&&/Tempo esgotado sem confirmação/i.test(attention.message)))return null;
 const recordedAt=Date.parse(attention.recordedAt);if(!Number.isFinite(recordedAt))return null;
 const delay=Math.min(120000,5000*2**Math.min(Math.max(0,retry.failures-1),5));
 const at=Math.max(retry.nextAttemptAt??0,recordedAt+delay);
 return canRecoverDeliveryUpload(draft,Math.max(now,at))?at:null;
}
/** Automatic replay is limited to classified transient upload failures and the exact legacy transport error. */
export function deliveryAutomaticUploadRetryAt(draft:DriverDeliveryOfflineDraft,now=Date.now()):number|null{
 const attention=draft.attention,retry=draft.synchronization?.retry;
 if(!attention||!retry)return null;
 const recordedAt=Date.parse(attention.recordedAt);if(!Number.isFinite(recordedAt))return null;
 const delay=Math.min(120000,5000*2**Math.min(Math.max(0,retry.failures-1),5));
 const at=Math.max(retry.nextAttemptAt??0,recordedAt+delay,deliveryUploadQuotaRetryAt(draft)??0);
 return canRecoverDeliveryUpload(draft,Math.max(now,at))?at:null;
}
export function canAutomaticallyRecoverDeliveryTimeout(draft:DriverDeliveryOfflineDraft):boolean{
 const at=deliveryAutomaticUploadRetryAt(draft);return at!==null&&at<=Date.now();
}

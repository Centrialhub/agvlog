import {describe,it,expect,vi,type Mock} from 'vitest';
import {createDeliverySubmission,replayPendingDeliverySubmissions,type DeliverySubmissionInput} from '@/lib/driver/driverDeliverySubmission';
import {canRecoverDeliveryUpload,deliveryTimeoutRetryAt,deliveryAutomaticUploadRetryAt} from '@/lib/driver/driverDeliveryUploadRecovery';
import type {DriverDeliveryOfflineDraft} from '@/lib/driver/driverDeliveryOfflineStore';

type Context={mocks:{rpc:Mock;upload:Mock;offline:Map<string,DriverDeliveryOfflineDraft>;offlineRemove:Mock};input:()=>DeliverySubmissionInput;result:unknown};
export function registerUploadRecoveryContractTests({mocks,input,result}:Context){
 describe('explicit recovery after five upload timeouts',()=>{
  it.each(['57014','55P03','40P01','53300','57P03','PGRST000','PGRST001','PGRST002','PGRST003'])('automatically resumes a saved %s RPC failure without uploading the canhoto again',async code=>{
   mocks.rpc.mockResolvedValueOnce({data:null,error:{code,message:'Temporary database outage'}});
   await createDeliverySubmission(input()).submit();
   const saved=[...mocks.offline.values()][0],payload=mocks.rpc.mock.calls[0][1];
   saved.state='needs_attention';saved.synchronization!.retry!.failures=5;saved.synchronization!.retry!.nextAttemptAt=null;
   saved.attention={kind:'upload_failure',code,message:'Temporary database outage',slot:null,expectedSha256:null,actualSha256:null,path:null,recordedAt:new Date(Date.now()-600000).toISOString()};
   mocks.upload.mockClear();mocks.rpc.mockClear();mocks.rpc.mockResolvedValue({data:result,error:null});
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true})).toMatchObject({confirmed:1,pending:0});
   expect(mocks.upload).not.toHaveBeenCalled();expect(mocks.rpc).toHaveBeenCalledTimes(1);expect(mocks.rpc.mock.calls[0][1]).toEqual(payload);
   expect(mocks.offlineRemove).toHaveBeenCalledWith(saved.requestId);
  });
  async function exhausted(){
   const data=input();data.photos=[];data.signatureDataUrl=null;
   await createDeliverySubmission(data).enqueue();
   const draft=[...mocks.offline.values()][0];draft.state='needs_attention';draft.uploadFailures=5;
   draft.synchronization!.retry={version:1,attempts:5,failures:5,nextAttemptAt:null,lastStatus:null,lastCode:null};
   draft.synchronization!.stage='needs_attention';const first=draft.synchronization!.uploads![0];first.state='needs_attention';
   draft.attention={kind:'upload_failure',code:null,message:'Tempo esgotado sem confirmação. Recupere o mesmo pedido.',slot:first.slot,
    expectedSha256:first.sha256,actualSha256:null,path:null,recordedAt:new Date().toISOString()};return draft;
  }
  it('recovers an unclassified legacy upload only on explicit retry with its original UUID and evidence',async()=>{
   const draft=await exhausted();draft.attention!.message='O upload seguro falhou. Tente novamente ou acione o suporte.';
   const firstFile=draft.receiptScan!.original.blob;expect(canRecoverDeliveryUpload(draft)).toBe(true);
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true})).toMatchObject({confirmed:0,pending:1});
   expect(mocks.upload).not.toHaveBeenCalled();
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryUploadFailures:true})).toMatchObject({confirmed:1,pending:0});
   expect(mocks.upload.mock.calls[0][0].file.size).toBe(firstFile.size);expect(mocks.rpc.mock.calls[0][1]._client_event_id).toBe(draft.requestId);
  });
  it('allows an explicit storage outage retry but never bypasses authorization or hash conflict',async()=>{
   const draft=await exhausted();draft.synchronization!.retry!.lastStatus=503;
   draft.synchronization!.retry!.lastCode='storage_unavailable';draft.attention!.code='storage_unavailable';expect(canRecoverDeliveryUpload(draft)).toBe(true);
   draft.synchronization!.retry!.lastStatus=403;expect(canRecoverDeliveryUpload(draft)).toBe(false);
   draft.synchronization!.retry!.lastStatus=503;draft.attention!.actualSha256='f'.repeat(64);expect(canRecoverDeliveryUpload(draft)).toBe(false);
  });
  it('automatically recovers the legacy generic upload after backoff with the original evidence and UUID',async()=>{
   const draft=await exhausted();draft.attention!.message='O upload seguro falhou. Tente novamente ou acione o suporte.';
   const at=deliveryAutomaticUploadRetryAt(draft)!;expect(at).toBeGreaterThan(Date.now());
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true})).toMatchObject({confirmed:0,pending:1,nextRetryAt:at,automaticRetryCount:1});expect(mocks.upload).not.toHaveBeenCalled();
   vi.spyOn(Date,'now').mockReturnValue(at);
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true})).toMatchObject({confirmed:1,pending:0});
   expect(mocks.rpc.mock.calls[0][1]._client_event_id).toBe(draft.requestId);
  });
  it('automatically recovers a classified storage outage but excludes permanent and integrity failures',async()=>{
   const draft=await exhausted();Object.assign(draft.synchronization!.retry!,{lastStatus:503,lastCode:'storage_unavailable'});draft.attention!.code='storage_unavailable';
   const at=deliveryAutomaticUploadRetryAt(draft)!;vi.spyOn(Date,'now').mockReturnValue(at);
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true})).toMatchObject({confirmed:1,pending:0});
   for(const patch of [{lastStatus:403},{lastStatus:422},{attempts:24}]){const blocked=structuredClone(draft);Object.assign(blocked.synchronization!.retry!,patch);expect(deliveryAutomaticUploadRetryAt(blocked)).toBeNull();}
  });
  it('automatically retries a saved timeout after a durable backoff, using the original request and counters',async()=>{
   const draft=await exhausted(),at=deliveryTimeoutRetryAt(draft)!;
   expect(at).toBe(Date.parse(draft.attention!.recordedAt)+80000);
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true})).toMatchObject({confirmed:0,pending:1,nextRetryAt:at,automaticRetryCount:1});
   expect(mocks.upload).not.toHaveBeenCalled();vi.spyOn(Date,'now').mockReturnValue(at);
   mocks.rpc.mockImplementationOnce(async()=>{expect(mocks.offline.get(draft.requestId)?.synchronization?.retry).toMatchObject({failures:5,attempts:8});return {data:result,error:null};});
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true})).toMatchObject({confirmed:1,pending:0});
   expect(mocks.rpc.mock.calls[0][1]._client_event_id).toBe(draft.requestId);
  });
  it('schedules a later automatic retry after a sixth timeout and never claims an unacknowledged result',async()=>{
   const draft=await exhausted();const at=deliveryTimeoutRetryAt(draft)!;vi.spyOn(Date,'now').mockReturnValue(at);
   mocks.upload.mockRejectedValue(new Error('Tempo esgotado sem confirmação. Recupere o mesmo pedido.'));
   await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true});
   expect(mocks.offline.get(draft.requestId)).toMatchObject({uploadFailures:6,synchronization:{retry:{failures:6,attempts:6}}});
   await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true});
   expect(mocks.upload).toHaveBeenCalledTimes(1);expect(mocks.offlineRemove).not.toHaveBeenCalled();
  });
  it('keeps quota, permanent errors, integrity conflicts and the lifetime cap out of automatic timeout recovery',async()=>{
   const draft=await exhausted();
   for(const status of [429,401,403,422]){const blocked=structuredClone(draft);blocked.synchronization!.retry!.lastStatus=status;expect(deliveryTimeoutRetryAt(blocked)).toBeNull();}
   for(const kind of ['remote_conflict','authorization','local_evidence_conflict'] as const){const blocked=structuredClone(draft);blocked.attention!.kind=kind;expect(deliveryTimeoutRetryAt(blocked)).toBeNull();}
   draft.synchronization!.retry!.attempts=24;expect(deliveryTimeoutRetryAt(draft)).toBeNull();
  });
  it('waits for an actor quota deadline greater than the timeout backoff, without touching either command',async()=>{
   const draft=await exhausted();draft.attention!.recordedAt=new Date(Date.now()-120000).toISOString();
   const quota=structuredClone(draft);quota.requestId='30000000-0000-4000-8000-000000000009';quota.attention!.code='upload_rate_limited';
   quota.synchronization!.retry!.lastStatus=429;quota.synchronization!.retry!.lastCode='upload_rate_limited';quota.synchronization!.retry!.nextAttemptAt=Date.now()+180000;
   mocks.offline.set(quota.requestId,quota);
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryTimedOut:true})).toMatchObject({confirmed:0,pending:2,automaticRetryCount:2,nextRetryAt:quota.synchronization!.retry!.nextAttemptAt});
   expect(mocks.upload).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('recovers the same files and command only on explicit synchronization, without resetting counters',async()=>{
   const draft=await exhausted(),bytes=draft.receiptScan!.original.blob;
   expect(await replayPendingDeliverySubmissions('tenant','driver-user')).toMatchObject({confirmed:0,pending:1});expect(mocks.upload).not.toHaveBeenCalled();
   mocks.rpc.mockImplementationOnce(async()=>{const pending=mocks.offline.get(draft.requestId)!;
    expect(pending.uploadFailures).toBe(5);expect(pending.synchronization!.retry).toMatchObject({failures:5,attempts:8});
    expect(pending.receiptScan!.original.blob).toEqual(bytes);return {data:result,error:null};});
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryUploadFailures:true})).toMatchObject({confirmed:1,pending:0});
   expect(mocks.rpc.mock.calls[0][1]._client_event_id).toBe(draft.requestId);
   expect(mocks.upload.mock.calls.map(call=>call[0].evidence.requestId)).toEqual([draft.requestId,draft.requestId]);
  });
  it('retains the sixth failure and stops, without an automatic retry loop or false ACK',async()=>{
   const draft=await exhausted();mocks.upload.mockRejectedValue(new Error('Tempo esgotado sem confirmação. Recupere o mesmo pedido.'));
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryUploadFailures:true})).toMatchObject({confirmed:0,pending:1});
   expect(mocks.offline.get(draft.requestId)).toMatchObject({state:'needs_attention',uploadFailures:6,synchronization:{retry:{failures:6,attempts:6}}});
   await replayPendingDeliverySubmissions('tenant','driver-user');expect(mocks.upload).toHaveBeenCalledTimes(1);expect(mocks.offlineRemove).not.toHaveBeenCalled();
  });
  it('does not bypass a cooldown, quota, authorization, permanent rejection or the lifetime cap',async()=>{
   const draft=await exhausted();
   for(const patch of [{lastStatus:429},{lastStatus:403},{lastStatus:422},{attempts:24},{nextAttemptAt:Date.now()+60000}]){
    const blocked=structuredClone(draft);Object.assign(blocked.synchronization!.retry!,patch);expect(canRecoverDeliveryUpload(blocked)).toBe(false);
   }
   for(const kind of ['authorization','remote_conflict','local_evidence_conflict'] as const){const blocked=structuredClone(draft);blocked.attention!.kind=kind;expect(canRecoverDeliveryUpload(blocked)).toBe(false);}
  });
  it('recovers a legacy quota rejection only after the quota window, with the same files and request',async()=>{
   const draft=await exhausted();draft.synchronization!.retry!.lastStatus=429;draft.synchronization!.retry!.lastCode='upload_rate_limited';
   draft.attention!.code='upload_rate_limited';draft.attention!.message='O upload seguro falhou. Tente novamente ou acione o suporte.';
   draft.attention!.recordedAt=new Date(Date.now()-61000).toISOString();const bytes=draft.receiptScan!.original.blob;
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryUploadFailures:true})).toMatchObject({confirmed:1,pending:0});
   expect(mocks.upload.mock.calls[0][0].file.size).toBe(bytes.size);expect(mocks.rpc.mock.calls[0][1]._client_event_id).toBe(draft.requestId);
  });
  it('keeps expired quota recovery explicit and rejects unknown errors, malformed dates and exhausted lifetime limits',async()=>{
   const draft=await exhausted();Object.assign(draft.synchronization!.retry!,{lastStatus:429,lastCode:'upload_rate_limited'});
   Object.assign(draft.attention!,{code:'upload_rate_limited',recordedAt:new Date(Date.now()-61000).toISOString()});
   expect(canRecoverDeliveryUpload(draft)).toBe(true);
   expect(await replayPendingDeliverySubmissions('tenant','driver-user')).toMatchObject({confirmed:0,pending:1});expect(mocks.upload).not.toHaveBeenCalled();
   for(const change of ['unknown','bad-date','lifetime','integrity']){
    const blocked=structuredClone(draft);
    if(change==='unknown')blocked.attention!.code='invalid_upload';
    if(change==='bad-date')blocked.attention!.recordedAt='invalid';
    if(change==='lifetime')blocked.synchronization!.retry!.attempts=24;
    if(change==='integrity')blocked.attention!.actualSha256='f'.repeat(64);
    expect(canRecoverDeliveryUpload(blocked)).toBe(false);
   }
  });
  it('does not hammer other drafts while an actor quota cooldown is active',async()=>{
   const draft=await exhausted();draft.synchronization!.retry!.lastStatus=429;draft.synchronization!.retry!.lastCode='upload_rate_limited';
   draft.attention!.code='upload_rate_limited';draft.attention!.recordedAt=new Date().toISOString();
   const next=structuredClone(draft);next.requestId='30000000-0000-4000-8000-000000000003';next.state='queued';next.attention=null;
   next.synchronization!.retry={version:1,attempts:0,failures:0,nextAttemptAt:null,lastStatus:null,lastCode:null};mocks.offline.set(next.requestId,next);
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryUploadFailures:true})).toMatchObject({confirmed:0,pending:2});
   expect(mocks.upload).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('retains a new quota rejection and its Retry-After deadline without losing evidence',async()=>{
   const draft=await exhausted();mocks.upload.mockRejectedValue(Object.assign(new Error('quota'),{status:429,code:'upload_rate_limited',retryAfterMs:180000}));
   const before=Date.now();await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryUploadFailures:true});
   const retained=mocks.offline.get(draft.requestId)!;expect(retained.synchronization!.retry!.nextAttemptAt).toBeGreaterThanOrEqual(before+180000);
   expect(retained).toMatchObject({state:'needs_attention',uploadFailures:6,synchronization:{retry:{failures:6,attempts:6,lastStatus:429}}});
   expect(mocks.offlineRemove).not.toHaveBeenCalled();await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryUploadFailures:true});
   expect(mocks.upload).toHaveBeenCalledTimes(1);
  });
  it('verifies stored bytes again before resending a recoverable upload',async()=>{
   const draft=await exhausted();draft.synchronization!.uploads![0].sha256='f'.repeat(64);
   await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryUploadFailures:true});
   expect(mocks.offline.get(draft.requestId)?.attention?.kind).toBe('local_evidence_conflict');expect(mocks.upload).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('preserves a recovery interrupted after uploading the original, and resumes only missing files',async()=>{
   const draft=await exhausted(),entry=draft.synchronization!.uploads![0];
   draft.state='queued';entry.state='uploaded';entry.path=`${draft.tenantId}/deliveries/${draft.tripId}/${draft.stopId}/receipt/original/${draft.requestId}-receipt-original-${entry.sha256}`;
   await replayPendingDeliverySubmissions('tenant','driver-user');expect(mocks.upload).not.toHaveBeenCalled();
   expect(await replayPendingDeliverySubmissions('tenant','driver-user',undefined,{retryUploadFailures:true})).toMatchObject({confirmed:1,pending:0});
   expect(mocks.upload).toHaveBeenCalledTimes(1);expect(mocks.upload.mock.calls[0][0].evidence.slot).toBe('receipt:processed');
  });
 });
}

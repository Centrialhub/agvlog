import {describe,it,expect,type Mock} from 'vitest';
import {createDeliverySubmission,replayPendingDeliverySubmissions,type DeliverySubmissionInput} from '@/lib/driver/driverDeliverySubmission';
import {canRecoverDeliveryUpload} from '@/lib/driver/driverDeliveryUploadRecovery';
import type {DriverDeliveryOfflineDraft} from '@/lib/driver/driverDeliveryOfflineStore';

type Context={mocks:{rpc:Mock;upload:Mock;offline:Map<string,DriverDeliveryOfflineDraft>;offlineRemove:Mock};input:()=>DeliverySubmissionInput;result:unknown};
export function registerUploadRecoveryContractTests({mocks,input,result}:Context){
 describe('explicit recovery after five upload timeouts',()=>{
  async function exhausted(){
   const data=input();data.photos=[];data.signatureDataUrl=null;
   await createDeliverySubmission(data).enqueue();
   const draft=[...mocks.offline.values()][0];draft.state='needs_attention';draft.uploadFailures=5;
   draft.synchronization!.retry={version:1,attempts:5,failures:5,nextAttemptAt:null,lastStatus:null,lastCode:null};
   draft.synchronization!.stage='needs_attention';const first=draft.synchronization!.uploads![0];first.state='needs_attention';
   draft.attention={kind:'upload_failure',code:null,message:'Tempo esgotado sem confirmação. Recupere o mesmo pedido.',slot:first.slot,
    expectedSha256:first.sha256,actualSha256:null,path:null,recordedAt:new Date().toISOString()};return draft;
  }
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

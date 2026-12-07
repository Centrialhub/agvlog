import {describe,it,expect,type Mock} from 'vitest';
import {canCompleteWithoutFailedThumbnail,createDeliverySubmission,replayPendingDeliverySubmissions,type DeliverySubmissionInput} from '@/lib/driver/driverDeliverySubmission';
import type {DriverDeliveryOfflineDraft} from '@/lib/driver/driverDeliveryOfflineStore';
import type {ReceiptScanResult} from '@/lib/driver/receiptScan';
type Context={mocks:{rpc:Mock;upload:Mock;offline:Map<string,DriverDeliveryOfflineDraft>;offlineRemove:Mock};input:()=>DeliverySubmissionInput;receiptScan:()=>ReceiptScanResult;file:()=>File;result:{event_id:string;operational_event_id:string;replayed:boolean}};
export function registerThumbnailContractTests({mocks,input,receiptScan,file,result}:Context){
describe('optional thumbnail never blocks the complete source proof',()=>{
 const thumbnailInput=():DeliverySubmissionInput=>({...input(),photos:[],signatureDataUrl:null,receiptScan:{...receiptScan(),thumbnail:file()}});
 it('retains original + processed proof and records an omitted preview after a thumbnail-only failure',async()=>{
  const upload=mocks.upload.getMockImplementation()!;
  mocks.upload.mockImplementation(async request=>{if(request.evidence.slot==='receipt:thumbnail')throw new Error('Miniatura indisponível');return upload(request);});
  expect(await createDeliverySubmission(thumbnailInput()).submit()).toMatchObject({queued:false});
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.rpc.mock.calls[0][1]._details).toMatchObject({receipt_original_path:expect.any(String),receipt_processed_path:expect.any(String),receipt_thumbnail_path:null,receipt_thumbnail_hash:null,receipt_thumbnail_omitted:true});
  expect(mocks.offline.size).toBe(0);
 });
 async function exhaustedThumbnail(){
  await createDeliverySubmission(thumbnailInput()).enqueue();const saved=[...mocks.offline.values()][0];const draft={...saved,synchronization:structuredClone(saved.synchronization)};
  for(const entry of draft.synchronization!.uploads!){const kind=entry.slot.split(':')[1];entry.state=kind==='thumbnail'?'needs_attention':'uploaded';
   entry.path=kind==='thumbnail'?null:`${draft.tenantId}/deliveries/${draft.tripId}/${draft.stopId}/receipt/${kind}/${draft.requestId}-${entry.slot.replace(':','-')}-${entry.sha256}`;}
  draft.state='needs_attention';draft.uploadFailures=5;draft.synchronization!.stage='needs_attention';
  draft.synchronization!.retry={version:1,attempts:7,failures:5,nextAttemptAt:null,lastStatus:null,lastCode:null};
  draft.attention={kind:'upload_failure',code:null,message:'Falha ao enviar a miniatura',slot:'receipt:thumbnail',expectedSha256:draft.synchronization!.uploads!.find(e=>e.slot==='receipt:thumbnail')!.sha256,actualSha256:null,path:null,recordedAt:new Date().toISOString()};
  mocks.offline.set(draft.requestId,draft);return draft;
 }
 it('recovers a legacy exhausted thumbnail with the same request and without resetting its failure history',async()=>{
  const draft=await exhaustedThumbnail();expect(canCompleteWithoutFailedThumbnail(draft)).toBe(true);
  mocks.rpc.mockImplementationOnce(async()=>{const pending=mocks.offline.get(draft.requestId)!;expect(pending.synchronization?.retry).toMatchObject({failures:5,attempts:8});
   expect(pending.synchronization?.optionalThumbnailFailure).toMatchObject({slot:'receipt:thumbnail',message:draft.attention!.message});return {data:result,error:null};});
  const replay=await replayPendingDeliverySubmissions('tenant','driver-user');expect(replay,JSON.stringify([...mocks.offline.values()].map(d=>({attention:d.attention,sync:d.synchronization})))).toMatchObject({confirmed:1,pending:0});
  expect(mocks.upload).not.toHaveBeenCalled();expect(mocks.rpc.mock.calls[0][1]._client_event_id).toBe(draft.requestId);
 });
 it('does not bypass a cooldown, a missing original or an evidence conflict',async()=>{
  const draft=await exhaustedThumbnail();const cooldown=structuredClone(draft);cooldown.synchronization!.retry!.nextAttemptAt=Date.now()+60_000;
  expect(canCompleteWithoutFailedThumbnail(cooldown)).toBe(false);
  const missing=structuredClone(draft);missing.synchronization!.uploads![0].state='pending';expect(canCompleteWithoutFailedThumbnail(missing)).toBe(false);
  const conflict=structuredClone(draft);conflict.attention!.kind='local_evidence_conflict';expect(canCompleteWithoutFailedThumbnail(conflict)).toBe(false);
  mocks.offline.set(draft.requestId,cooldown);expect(await replayPendingDeliverySubmissions('tenant','driver-user')).toMatchObject({confirmed:0,pending:1});expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('never reports an ACK when the one bounded final confirmation fails',async()=>{
  const draft=await exhaustedThumbnail();mocks.rpc.mockResolvedValueOnce({data:null,error:{code:'500',message:'Serviço indisponível'}});
  expect(await replayPendingDeliverySubmissions('tenant','driver-user')).toMatchObject({confirmed:0,pending:1});
  expect(mocks.offline.has(draft.requestId)).toBe(true);expect(mocks.offlineRemove).not.toHaveBeenCalled();expect(mocks.rpc).toHaveBeenCalledTimes(1);
 });
});

}

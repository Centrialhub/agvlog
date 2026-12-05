import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeliverySubmission, type DeliverySubmissionInput } from '@/lib/driver/driverDeliverySubmission';
import { type DriverDeliveryOfflineDraft } from '@/lib/driver/driverDeliveryOfflineStore';
const mocks = vi.hoisted(() => ({
  rpc:vi.fn(),upload:vi.fn(),remove:vi.fn(),refreshSession:vi.fn(),offline:new Map<string,DriverDeliveryOfflineDraft>(),
  offlineSave:vi.fn(),offlineList:vi.fn(),offlineRemove:vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({supabase:{rpc:mocks.rpc,auth:{refreshSession:mocks.refreshSession}}}));
vi.mock('@/lib/secureUpload', () => ({uploadSecureFile:mocks.upload,removeSecureFiles:mocks.remove}));
vi.mock('@/lib/driver/driverDeliveryOfflineStore',async importOriginal=>({
  ...await importOriginal<typeof import('@/lib/driver/driverDeliveryOfflineStore')>(),
  driverDeliveryOfflineStore:{
    save:mocks.offlineSave,
    list:mocks.offlineList,
    remove:mocks.offlineRemove,
  },
}));
const result = {event_id:'10000000-0000-4000-8000-000000000001',operational_event_id:'20000000-0000-4000-8000-000000000001',replayed:false};
const file = () => new File([new Uint8Array(16)],'photo.png',{type:'image/png'});
const receiptScan=()=>({original:file(),processed:file(),capturedAt:'2026-09-10T10:00:00.000Z',scanMode:'document_scan' as const,
  crop:{left:0.02,top:0.02,right:0.98,bottom:0.98},quality:{accepted:true,sourceWidth:2000,sourceHeight:3000,
    processedWidth:1900,processedHeight:2800,brightness:180,contrast:40,sharpness:12,requiresConfirmation:false,
    glareRatio:0.01,edgeCutRisk:false,estimatedDpi:422,processingMs:25,warnings:[],rejectionReasons:[]},
  qualityPolicy:{source:'baseline' as const,policy_id:null,version:1,tenant_id:'tenant',client_id:null,
    thresholds:{min_source_pixels:2_000_000,min_processed_short_side:900,min_brightness_reject:38,min_brightness_warn:58,
      max_brightness_reject:248,max_glare_warn:.08,min_contrast_reject:8,min_contrast_warn:16,min_sharpness_reject:2,
      min_sharpness_warn:3.5,edge_cut_action:'warn' as const},resolved_at:'2026-09-10T09:59:00.000Z'}});
const input = (): DeliverySubmissionInput => ({tenantId:'tenant',actorId:'driver-user',tripId:'trip',stopId:'stop',expectedStatus:'arrived',eventKey:'entregue',
  photos:[file()],receiptScan:receiptScan(),signatureDataUrl:'data:image/png;base64,AA==',details:{receiver_name:'Recebedor',notes:'Entregue',
    latitude:-23.55052,longitude:-46.633308,accuracy_m:8,fiscal_snapshot:{version:1,tenant_id:'tenant',actor_id:'driver-user',
      trip_id:'trip',stop_id:'stop',captured_at:'2026-09-10T09:58:00.000Z',revision:'a'.repeat(32),documents:[]}}});
afterEach(()=>vi.restoreAllMocks());

beforeEach(() => {
  vi.clearAllMocks();
  for(const mock of [mocks.rpc,mocks.upload,mocks.remove,mocks.refreshSession,mocks.offlineSave,mocks.offlineList,mocks.offlineRemove])mock.mockReset();
  mocks.offline.clear();
  Object.defineProperty(navigator,'onLine',{configurable:true,value:true});
  mocks.offlineSave.mockImplementation(async(draft:DriverDeliveryOfflineDraft)=>{mocks.offline.set(draft.requestId,draft);});
  mocks.offlineList.mockImplementation(async(tenantId:string,actorId:string)=>[...mocks.offline.values()].filter(value=>value.tenantId===tenantId&&value.actorId===actorId));
  mocks.offlineRemove.mockImplementation(async(requestId:string)=>{mocks.offline.delete(requestId);});
  mocks.rpc.mockResolvedValue({data:result,error:null});
  mocks.upload.mockImplementation(async(request:{tenantId:string;folder:string;file:File;evidence:{requestId:string;slot:string;sha256:string}})=>
    `${request.tenantId}/${request.folder}/${request.evidence.requestId}-${request.evidence.slot.replace(':','-')}-${request.evidence.sha256}`);
  mocks.remove.mockResolvedValue(undefined);mocks.refreshSession.mockResolvedValue({data:{session:null},error:new Error('refresh unavailable')});
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({blob:async () => new Blob([new Uint8Array(16)],{type:'image/png'})}));
});

describe('durable background delivery enqueue',()=>{
  it('releases the photo form after durable save and uploads only during background synchronization',async()=>{
    const data=input(),attempt=createDeliverySubmission(data);
    expect(await attempt.enqueue()).toMatchObject({queued:true,needs_attention:false});
    expect(mocks.upload).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
    const stored=[...mocks.offline.values()][0];
    expect(stored.receiptScan?.original.blob.size).toBeGreaterThan(0);
    expect(stored.receiptScan?.processed.blob.size).toBeGreaterThan(0);
    expect(stored.photos).toHaveLength(1);expect(stored.signature?.blob.size).toBeGreaterThan(0);
    expect(attempt.canRevise).toBe(false);
    expect(await attempt.submit()).toMatchObject({queued:false,event_id:result.event_id});
    expect(mocks.rpc).toHaveBeenCalledTimes(1);expect(mocks.offline.size).toBe(0);
  });
  it('never releases a photo submission when its durable save fails',async()=>{
    mocks.offlineSave.mockRejectedValueOnce(new Error('Quota indisponível'));
    const attempt=createDeliverySubmission(input());
    await expect(attempt.enqueue()).rejects.toThrow('Quota indisponível');
    expect(attempt.canRevise).toBe(true);expect(mocks.upload).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

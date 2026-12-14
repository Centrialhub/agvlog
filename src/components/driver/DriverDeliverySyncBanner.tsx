import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CloudUpload, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useTenant } from '@/hooks/useTenant';
import { invalidateDeliveryQueries, replayPendingDeliverySubmissions } from '@/lib/driver/driverDeliverySubmission';
import { supabase } from '@/integrations/supabase/client';
import { DRIVER_OFFLINE_OUTBOX_CHANGED } from '@/lib/driver/driverOfflineOutbox';
import {DRIVER_DELIVERY_CONFIRMED,type DriverDeliveryConfirmation} from '@/lib/driver/driverDeliveryConfirmation';
import {driverDeliveryOfflineStore} from '@/lib/driver/driverDeliveryOfflineStore';
import {pendingDeliveryReplayState} from '@/lib/driver/driverDeliveryReplayState';
import {deliveryUploadQuotaRetryAt} from '@/lib/driver/driverDeliveryUploadRecovery';

export function DriverDeliverySyncBanner(){
  const client=useQueryClient();
  const {currentTenant}=useTenant();const {user}=useAuth();const isOnline=useOnlineStatus();const wasOnline=useRef(isOnline);
  const tenant=currentTenant?.id,actor=user?.id;
  const query=useQuery({queryKey:['driver_delivery_outbox_replay',tenant,actor],enabled:!!tenant&&!!actor&&isOnline,retry:false,staleTime:Infinity,
    refetchInterval:q=>q.state.data?.pending&&q.state.data.pending>q.state.data.needsAttention&&!(q.state.data.nextRetryAt&&q.state.data.nextRetryAt>Date.now())?5000:false,
    refetchIntervalInBackground:true,
    queryFn:async()=>{const result=await replayPendingDeliverySubmissions(tenant!,actor!,undefined,{retryTimedOut:true});if(result.confirmed)void invalidateDeliveryQueries(client);return result;}});
  const refetch=query.refetch;
  useEffect(()=>{
    let disposed=false,revision=0;
    const confirmed=(event:Event)=>{
      const detail=(event as CustomEvent<DriverDeliveryConfirmation>).detail;
      if(!detail||detail.tenantId!==tenant||detail.actorId!==actor)return;
      const current=++revision;
      // Do not wait for the remaining uploads, or restart/cancel their replay.
      void driverDeliveryOfflineStore.list(tenant!,actor!).then(remaining=>{
        if(disposed||current!==revision)return;
        const state=pendingDeliveryReplayState(remaining,true,Math.max(0,...remaining.map(draft=>deliveryUploadQuotaRetryAt(draft)??0)));
        client.setQueryData(['driver_delivery_outbox_replay',tenant,actor],{confirmed:0,cleaned:0,rejected:0,superseded:0,...state});
      }).catch(()=>undefined);
      // Only the visible delivery graph: avoid restarting full-load prefetches.
      for(const key of ['driver_delivery_stops','driver_stops','driver_delivery_fiscal_snapshot','driver_operational_event_history']){
        void client.invalidateQueries({queryKey:[key,tenant],refetchType:'active'},{cancelRefetch:false});
      }
    };
    window.addEventListener(DRIVER_DELIVERY_CONFIRMED,confirmed);
    return()=>{disposed=true;window.removeEventListener(DRIVER_DELIVERY_CONFIRMED,confirmed);};
  },[client,tenant,actor]);
  useEffect(()=>{if(isOnline&&!wasOnline.current)void refetch({cancelRefetch:false});wasOnline.current=isOnline;},[isOnline,refetch]);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const schedule=()=>{
      // Saves made by this replay are progress notifications, not new attempts.
      if(!isOnline||query.isFetching||timer!==undefined)return;
      timer=setTimeout(()=>{timer=undefined;void refetch({cancelRefetch:false});},0);
    };
    window.addEventListener(DRIVER_OFFLINE_OUTBOX_CHANGED,schedule);
    const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{if(event==='TOKEN_REFRESHED')schedule();});
    return()=>{if(timer!==undefined)clearTimeout(timer);window.removeEventListener(DRIVER_OFFLINE_OUTBOX_CHANGED,schedule);subscription.unsubscribe();};
  },[isOnline,query.isFetching,refetch,tenant,actor]);
  useEffect(()=>{
    const at=query.data?.nextRetryAt;
    if(!isOnline||query.isFetching||at==null)return;
    const timer=setTimeout(()=>void refetch({cancelRefetch:false}),Math.min(2_147_483_647,Math.max(1,at-Date.now())));
    return()=>clearTimeout(timer);
  },[isOnline,query.isFetching,query.data?.nextRetryAt,refetch,tenant,actor]);
  if(query.error)return <Link to="/driver/sync" className="flex items-center justify-center gap-2 bg-destructive/10 px-4 py-2 text-center text-xs text-destructive">
    <AlertTriangle aria-hidden="true" className="h-4 w-4"/>Não foi possível ler os envios pendentes. Toque para revisar.
  </Link>;
  if(!query.data?.pending)return null;
  const needsReview=query.data.needsAttention-(query.data.automaticRetryCount??0);
  if(needsReview>0)return <div role="alert"><Link to="/driver/sync" className="block bg-destructive/10 px-4 py-2 text-center text-xs text-destructive">{needsReview} envio(s) precisam de revisão. Toque para conferir; ainda não foram confirmados.</Link></div>;
  return <Link to="/driver/sync" className="flex items-center justify-center gap-2 bg-primary/10 px-4 py-2 text-center text-xs text-primary">
    <CloudUpload aria-hidden="true" className="h-4 w-4"/>{query.data.pending} {query.data.pending===1?'envio salvo':'envios salvos'}. O app enviará automaticamente; não refaça a baixa.
  </Link>;
}

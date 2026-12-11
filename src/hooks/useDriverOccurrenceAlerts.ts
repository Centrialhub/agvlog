import {useEffect} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {z} from 'zod';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';
import {useTenant} from '@/hooks/useTenant';
import type {OperationalEvent} from '@/hooks/useOperationalEvents';

const rowSchema=z.object({id:z.string().uuid(),tenant_id:z.string().uuid(),event_type:z.string(),description:z.string().nullable(),
 label:z.string().nullable(),event_label:z.string().nullable(),created_at:z.string().datetime({offset:true}),resolved_at:z.null()});
export type DriverOccurrenceAlert=z.infer<typeof rowSchema>;
export async function readDriverOccurrenceAlerts(tenant:string,signal?:AbortSignal){
 const {data,error}=await supabase.from('operational_events').select('id,tenant_id,event_type,description,label:report_details->>label,event_label:report_details->>event_label,created_at,resolved_at')
  .eq('tenant_id',tenant).or('payload->>source.eq.driver_app,and(payload->>source.eq.operation,report_details->>event_subtype.eq.solicitar_reentrega)').is('resolved_at',null).neq('event_type','delivered')
  .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(30).abortSignal(signal??new AbortController().signal);
 if(error)throw error;
 const rows=z.array(rowSchema).max(30).parse(data);
 if(rows.some(row=>row.tenant_id!==tenant))throw new Error('Ocorrência fora da empresa selecionada.');
 return rows;
}
export function useDriverOccurrenceAlerts(){
 const {user}=useAuth();const {currentTenant,currentRole}=useTenant();const client=useQueryClient();
 const tenant=currentTenant?.id,actor=user?.id;const key=['driver-occurrence-alerts',tenant,actor,currentRole];
 const query=useQuery({queryKey:key,enabled:!!tenant&&!!actor&&['owner','admin','operator'].includes(currentRole??''),retry:false,
  staleTime:0,refetchInterval:10000,refetchIntervalInBackground:true,refetchOnWindowFocus:'always',refetchOnReconnect:'always',
  queryFn:({signal})=>readDriverOccurrenceAlerts(tenant!,signal)});
 useEffect(()=>{
  if(!tenant||!actor||!['owner','admin','operator'].includes(currentRole??''))return;
  const channel=supabase.channel(`driver-occurrence-alerts:${tenant}:${actor}`).on('postgres_changes',
   {event:'*',schema:'public',table:'operational_events',filter:`tenant_id=eq.${tenant}`},()=>void client.invalidateQueries({queryKey:key})).subscribe();
  return()=>{void supabase.removeChannel(channel);};
 },[tenant,actor,currentRole,client]);
 return query;
}

export function useDriverOccurrenceDetail(id:string|null){
 const {user}=useAuth();const {currentTenant,currentRole}=useTenant();const tenant=currentTenant?.id,actor=user?.id;
 const validId=!!id&&z.string().uuid().safeParse(id).success;
 const query=useQuery({queryKey:['driver-occurrence-detail',tenant,actor,currentRole,id],
  enabled:!!tenant&&!!actor&&validId&&['owner','admin','operator'].includes(currentRole??''),retry:false,staleTime:0,
  queryFn:async({signal})=>{
   const {data,error}=await supabase.from('operational_events').select('*,loads!operational_events_load_id_fkey(load_number),drivers!operational_events_driver_id_fkey(id,name),clients!operational_events_client_id_fkey(company_name),vehicles!operational_events_vehicle_id_fkey(plate),fiscal_documents!operational_events_fiscal_document_id_fkey(invoice_number)')
    .eq('tenant_id',tenant!).eq('id',id!).abortSignal(signal).maybeSingle();
   if(error)throw error;
   if(!data||data.id!==id||data.tenant_id!==tenant)throw new Error('Ocorrência não encontrada nesta empresa ou sem permissão.');
   return data as unknown as OperationalEvent;
  }});
 return {...query,invalidId:!!id&&!validId};
}

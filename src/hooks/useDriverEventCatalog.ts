import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {z} from 'zod';
import {supabase} from '@/integrations/supabase/client';
import {useTenant} from '@/hooks/useTenant';
import {useAuth} from '@/hooks/useAuth';

export const driverEventCatalogRow=z.object({id:z.string().uuid(),tenant_id:z.string().uuid(),label:z.string().min(3).max(80),enabled:z.boolean(),revision:z.number().int().positive()});
export type DriverEventCatalogRow=z.infer<typeof driverEventCatalogRow>;
export function useDriverEventCatalog(){
 const {currentTenant}=useTenant();const {user}=useAuth();const client=useQueryClient();
 const tenant=currentTenant?.id,actor=user?.id;
 const queryKey=['driver-event-catalog',tenant,actor];
 const query=useQuery({queryKey,enabled:!!tenant&&!!actor,retry:false,staleTime:10000,refetchInterval:30000,
  queryFn:async({signal})=>{
   const {data,error}=await supabase.from('driver_event_catalog' as never).select('id,tenant_id,label,enabled,revision').eq('tenant_id',tenant!).order('label').abortSignal(signal);
   if(error)throw error;
   const rows=z.array(driverEventCatalogRow).parse(data);
   if(rows.some(row=>row.tenant_id!==tenant))throw new Error('Catálogo de outra empresa.');
   return rows;
  }});
 const save=useMutation({mutationFn:async(row:{id:string;label:string;enabled:boolean;revision:number})=>{
  if(!tenant||!actor)throw new Error('Entre e selecione a empresa.');
  const {data,error}=await supabase.rpc('save_driver_event_catalog_v1' as never,{_tenant_id:tenant,_id:row.id,_label:row.label.trim(),_enabled:row.enabled,_expected_revision:row.revision} as never);
  if(error)throw error;
  const result=driverEventCatalogRow.parse(data);
  if(result.tenant_id!==tenant||result.id!==row.id)throw new Error('Resposta do cadastro incompatível.');
  return result;
 },onSuccess:()=>client.invalidateQueries({queryKey})});
 return {...query,save};
}

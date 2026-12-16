import {useRef} from 'react';
import {useQuery} from '@tanstack/react-query';
import {supabase} from '@/integrations/supabase/client';
import {parseManagementCash} from '@/lib/financial/managementOverview';
export function useFinanceManagementCash(tenant:string,actor:string,from:string|null,to:string|null,enabled:boolean){
 const scope=useRef({tenant,actor});scope.current={tenant,actor};
 return useQuery({queryKey:['finance-management-cash',tenant,actor,from,to],enabled,retry:false,refetchOnWindowFocus:true,refetchInterval:60000,queryFn:async({signal})=>{
  const {data,error}=await supabase.rpc('get_finance_management_cash_overview' as never,{_tenant_id:tenant,_from:from,_to:to} as never).abortSignal(signal);
  if(error)throw error;if(scope.current.tenant!==tenant||scope.current.actor!==actor)throw new Error('A sessão financeira mudou.');return parseManagementCash(data,tenant,actor,from,to);
 }});
}

import {useQuery} from '@tanstack/react-query';
import {useTenant} from './useTenant';
import {useAuth} from './useAuth';
import {readFinanceContractors} from '@/lib/financial/contractors';
export function useFinanceContractors(){
 const {currentTenant}=useTenant();const {user}=useAuth();
 return useQuery({queryKey:['finance-contractors',currentTenant?.id,user?.id],enabled:!!currentTenant&&!!user,retry:false,
  queryFn:()=>readFinanceContractors(currentTenant!.id,user!.id)});
}

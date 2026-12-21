import {supabase} from '@/integrations/supabase/client';
import type {Client} from '@/hooks/useClients';
import {contractorDirectorySchema,contractorGroupsSchema} from './contractorsContract';
type Rpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
async function rpc(name:string,args:Record<string,unknown>){const response=await(supabase.rpc as unknown as Rpc).call(supabase,name,args);if(response.error)throw response.error;return response.data;}
export async function readFinanceContractors(tenant:string,actor:string){
 const data=contractorDirectorySchema.parse(await rpc('get_finance_contractor_directory',{_tenant_id:tenant}));
 if(data.tenant_id!==tenant||data.actor_id!==actor||data.rows.some(row=>row.tenant_id!==tenant)||new Set(data.rows.map(row=>row.id)).size!==data.rows.length)throw Error('Cadastro financeiro fora da empresa ou sessão atual.');
 return data.rows as unknown as Client[];
}
export async function readContractorGroups(tenant:string,actor:string,from:string|null,to:string|null){
 const data=contractorGroupsSchema.parse(await rpc('get_finance_contractor_groups',{_tenant_id:tenant,_from:from,_to:to}));
 if(data.tenant_id!==tenant||data.actor_id!==actor||data.from!==from||data.to!==to||new Set(data.rows.map(row=>row.id)).size!==data.rows.length
  ||data.rows.some(row=>row.portfolio.tenant_id!==tenant||row.portfolio.client_id!==row.id||row.portfolio.from!==from||row.portfolio.to!==to))throw Error('Agrupamento fora da empresa, contratante ou período solicitado.');
 return data;
}

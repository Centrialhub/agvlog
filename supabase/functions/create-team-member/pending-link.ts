import type {SupabaseClient,User} from '@supabase/supabase-js';

export async function assertPendingInternalAccount(admin:SupabaseClient,user:User,tenant:string,role:string){
  const [members,portals,drivers,workspaces,company]=await Promise.all([
    admin.from('tenant_memberships').select('tenant_id,role,active').eq('user_id',user.id),
    admin.from('client_portal_access').select('id').eq('user_id',user.id).limit(1),
    admin.from('drivers').select('id').eq('user_id',user.id).limit(1),
    admin.from('workspace_memberships').select('workspace_id,role').eq('user_id',user.id),
    admin.from('tenants').select('workspace_id').eq('id',tenant).maybeSingle(),
  ]);
  if([members,portals,drivers,workspaces,company].some(result=>result.error))
    throw new Error('Não foi possível conferir os vínculos deste acesso. Tente novamente.');
  const row=members.data?.[0];
  const workspace=company.data?.workspace_id;
  if(members.data?.length!==1||row?.tenant_id!==tenant||!row.active||row.role!==role||portals.data?.length||drivers.data?.length
    ||!workspace||workspaces.data?.some(w=>w.workspace_id!==workspace||['owner','driver','client'].includes(String(w.role))))
    throw new Error('Este e-mail já possui vínculos que exigem conferência. Use o convite por e-mail ou revise o acesso existente.');
  if(user.email_confirmed_at||user.confirmed_at||user.last_sign_in_at||user.app_metadata?.driver_username_managed)
    throw new Error('Este acesso já foi ativado. Use a redefinição por e-mail; a senha existente não será alterada.');
}

export async function findPendingInternalAccount(admin:SupabaseClient,email:string,tenant:string,role:string){
  for(let page=1;;page++){
    const {data,error}=await admin.auth.admin.listUsers({page,perPage:100});
    if(error)throw new Error('Não foi possível consultar o acesso existente. Tente novamente.');
    const user=data.users.find(user=>user.email?.toLowerCase()===email);
    if(user){await assertPendingInternalAccount(admin,user,tenant,role);return user;}
    if(data.users.length<100)return null;
  }
}

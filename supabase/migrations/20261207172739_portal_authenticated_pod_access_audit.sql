-- The same caller-scoped authorization controls metadata and its audit receipt.
create function public.log_client_pod_access_v1(_tenant_id uuid,_pod_id uuid,_success boolean,_source text default 'portal_pod_download')
returns void language plpgsql security definer set search_path='' as $function$
declare v_document uuid;
begin
 if auth.uid() is null then raise exception 'unauthenticated' using errcode='42501';end if;
 if _source is null or _source not in ('portal_pod_download','portal_pod_preview') or _success is null then raise exception 'invalid_pod_access' using errcode='22023';end if;
 if private.request_tenant_id() is distinct from _tenant_id then raise exception 'tenant_context_mismatch' using errcode='42501';end if;
 select pod.fiscal_document_id into v_document from public.proof_of_delivery pod
 where pod.id=_pod_id and pod.tenant_id=_tenant_id
 and public.portal_user_can_download_fiscal_document(_tenant_id,pod.fiscal_document_id);
 if v_document is null then raise exception 'access_denied' using errcode='42501';end if;
 insert into public.entity_audit_log(tenant_id,entity_type,entity_id,action,old_data,new_data,actor_user_id,actor_role,source)
 values(_tenant_id,'proof_of_delivery',_pod_id,'pod_download',null,jsonb_build_object('fiscal_document_id',v_document,'success',_success),auth.uid(),'portal',_source);
end;$function$;
revoke all on function public.log_client_pod_access_v1(uuid,uuid,boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.log_client_pod_access_v1(uuid,uuid,boolean,text) to authenticated;

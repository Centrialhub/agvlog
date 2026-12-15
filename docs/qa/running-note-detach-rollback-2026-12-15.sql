-- Restore the public wrapper only. Preserve valid detach data and cached ACKs.
set local lock_timeout='3s';
do $guard$ begin
 if (select md5(prosrc) from pg_proc where oid='public.change_load_documents(jsonb)'::regprocedure) is distinct from '4ddd97606921f79ca346eefaa8767518' then raise exception 'running_detach_rollback_source_changed';end if;
end $guard$;
CREATE OR REPLACE FUNCTION public.change_load_documents(_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tenant uuid;v_load uuid;v_actor uuid:=auth.uid();v_request uuid;v_key text;v_hash text;v_docs uuid[];
 v_cached public.idempotency_keys%rowtype;v_result jsonb;
begin
 if jsonb_typeof(_payload) is distinct from 'object' then raise exception 'invalid_document_change' using errcode='22023';end if;
 v_tenant:=(_payload->>'tenant_id')::uuid;v_load:=(_payload->>'load_id')::uuid;v_request:=(_payload->>'request_id')::uuid;
 if v_actor is null or not coalesce(public.is_tenant_operator_or_admin(v_tenant),false) then raise exception 'not_authorized' using errcode='42501';end if;
 if v_request is null or v_load is null or jsonb_typeof(_payload->'document_ids') is distinct from 'array'
  or coalesce(_payload->>'revision','')!~'^[0-9a-f]{64}$' then raise exception 'invalid_document_change' using errcode='22023';end if;
 select array_agg(value::uuid order by value::uuid) into v_docs from jsonb_array_elements_text(_payload->'document_ids');
 v_key:='change_load_documents:'||v_actor::text||':'||v_request::text;
 v_hash:=encode(sha256(convert_to((_payload-'request_id')::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtext('change_load_documents'),hashtext(v_tenant::text||':'||v_key));
 perform tenant_id from public.tenant_memberships where tenant_id=v_tenant and user_id=v_actor and active
  and role::text in('owner','admin','operator') for share nowait;
 if not found then raise exception 'not_authorized' using errcode='42501';end if;
 select * into v_cached from public.idempotency_keys where tenant_id=v_tenant and key_value=v_key;
 if found then
  if v_cached.operation is distinct from 'change_load_documents' or v_cached.payload_hash is distinct from v_hash then
   raise exception 'document_change_idempotency_mismatch' using errcode='22023';end if;
  if v_cached.response_body->>'request_id' is distinct from v_request::text then
   raise exception 'document_change_replay_requires_reconciliation' using errcode='23514';end if;
  return v_cached.response_body;
 end if;
 if _payload->>'action'='attach' and jsonb_typeof(_payload->'target_stop') is distinct from 'object' then
  raise exception 'explicit_document_stop_required' using errcode='22023';end if;
 if _payload->>'action'='attach' and exists(select 1 from public.loads where id=v_load and tenant_id=v_tenant and status in('in_transit','partial_delivery')) then
  v_result:=private.attach_running_note_v1(v_tenant,v_load,v_docs,'attach',_payload->'target_stop',_payload->>'reason',_payload->>'revision')||jsonb_build_object('request_id',v_request);
 else
 v_result:=public._change_load_documents(v_tenant,v_load,v_docs,_payload->>'action',_payload->'target_stop',_payload->>'reason',_payload->>'revision')
  ||jsonb_build_object('request_id',v_request);
 end if;
 insert into public.idempotency_keys(tenant_id,key_value,operation,idempotency_key,payload_hash,result_id,response_body)
  values(v_tenant,v_key,'change_load_documents',v_request::text,v_hash,v_request,v_result);
 return v_result;
exception when lock_not_available then raise exception 'composition_concurrent_change' using errcode='40001';
end;
$function$
;

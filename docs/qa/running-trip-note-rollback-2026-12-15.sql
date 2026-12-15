-- Manual guarded rollback: restore API dispatch only, preserve all included data.
do $guard$ begin
 if (select md5(prosrc) from pg_proc where oid='public.change_load_documents(jsonb)'::regprocedure)<>'94832b412474b03fe793a7c67a36b711' or (select md5(prosrc) from pg_proc where oid='public.get_load_document_change_context(uuid,uuid,uuid[])'::regprocedure)<>'86e6f33c79c851b787d3d2932d1ee317' then raise exception 'running_note_rollback_source_changed';end if;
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
 v_result:=public._change_load_documents(v_tenant,v_load,v_docs,_payload->>'action',_payload->'target_stop',_payload->>'reason',_payload->>'revision')
  ||jsonb_build_object('request_id',v_request);
 insert into public.idempotency_keys(tenant_id,key_value,operation,idempotency_key,payload_hash,result_id,response_body)
  values(v_tenant,v_key,'change_load_documents',v_request::text,v_hash,v_request,v_result);
 return v_result;
exception when lock_not_available then raise exception 'composition_concurrent_change' using errcode='40001';
end;
$function$
;
CREATE OR REPLACE FUNCTION public.get_load_document_change_context(_tenant_id uuid, _load_id uuid, _document_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_snapshot jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_tenant_operator_or_admin(_tenant_id),false) then raise exception 'not_authorized' using errcode='42501';end if;
 if coalesce(cardinality(_document_ids),0)=0 or cardinality(_document_ids)<>(select count(distinct id) from unnest(_document_ids) ids(id)) then
  raise exception 'invalid_document_selection' using errcode='22023';end if;
 perform public._assert_load_replanning_graph(_tenant_id,array[_load_id]);
 if (select count(*) from public.fiscal_documents where id=any(_document_ids) and tenant_id=_tenant_id)<>cardinality(_document_ids) then
  raise exception 'document_ownership_mismatch' using errcode='23514';end if;
 v_snapshot:=public._load_document_change_snapshot(_tenant_id,_load_id,_document_ids);
 return v_snapshot||jsonb_build_object('revision',encode(sha256(convert_to(v_snapshot::text,'UTF8')),'hex'));
end;
$function$
;
notify pgrst,'reload schema';


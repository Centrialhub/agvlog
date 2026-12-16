-- Keep markers, RLS, history read and current frontend. Committed request replay remains available.
begin;
do $guard$ begin if (select md5(prosrc) from pg_proc where oid='public.create_external_delivery_history_v1(jsonb)'::regprocedure) <> '12689c88220e6648f85b9657712d0f4c' then raise exception 'rollback_source_changed';end if;end;$guard$;
create or replace function public.create_external_delivery_history_v1(_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_tenant uuid;v_actor uuid:=auth.uid();v_request uuid;v_ids uuid[];v_hash text;v_label text;v_reference text;
 v_previous public.external_delivery_history_groups%rowtype;v_group uuid:=gen_random_uuid();v_response jsonb;v_snapshot jsonb;v_count int;
begin
 if jsonb_typeof(_payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(_payload) k
  where k not in('tenant_id','request_id','label','external_reference','document_ids','confirmed_external_delivery')) then
  raise exception 'invalid_external_history_command' using errcode='22023';end if;
 v_tenant:=(_payload->>'tenant_id')::uuid;v_request:=(_payload->>'request_id')::uuid;
 if v_actor is null or not coalesce(public.is_tenant_operator_or_admin(v_tenant),false) then raise exception 'not_authorized' using errcode='42501';end if;
 perform tenant_id from public.tenant_memberships where tenant_id=v_tenant and user_id=v_actor and active
  and role::text in('owner','admin','operator') for share nowait;
 if not found then raise exception 'not_authorized' using errcode='42501';end if;
 v_label:=nullif(btrim(_payload->>'label'),'');v_reference:=nullif(btrim(_payload->>'external_reference'),'');
 if v_request is null or v_label is null or length(v_label)>2000 or length(v_reference)>100
  or _payload->'confirmed_external_delivery' is distinct from 'true'::jsonb
  or jsonb_typeof(_payload->'document_ids') is distinct from 'array' then
  raise exception 'external_history_confirmation_required' using errcode='22023';end if;
 select array_agg(value::uuid order by value::uuid) into v_ids from jsonb_array_elements_text(_payload->'document_ids');
 if coalesce(cardinality(v_ids),0) not between 1 and 10000 or cardinality(v_ids)<>(select count(distinct id) from unnest(v_ids) ids(id)) then
  raise exception 'invalid_document_selection' using errcode='22023';end if;
 v_hash:=encode(sha256(convert_to(jsonb_build_object('label',v_label,'external_reference',v_reference,'document_ids',v_ids,'confirmed_external_delivery',true)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended(v_tenant::text||':'||v_actor::text||':external-history:'||v_request::text,0));
 select * into v_previous from public.external_delivery_history_groups where tenant_id=v_tenant and actor_id=v_actor and request_id=v_request;
 if found then
  if v_previous.payload_hash is distinct from v_hash then raise exception 'request_payload_mismatch' using errcode='22023';end if;
  return v_previous.response;
 end if;
 raise exception 'external_history_creation_paused' using errcode='23514';
 perform id from public.fiscal_documents where tenant_id=v_tenant and id=any(v_ids) order by id for update nowait;
 get diagnostics v_count=row_count;
 if v_count<>cardinality(v_ids) or exists(select 1 from public.fiscal_documents f where f.id=any(v_ids)
  and(f.tenant_id is distinct from v_tenant or f.document_type is distinct from 'inbound' or f.deleted_at is not null
   or f.status is distinct from 'confirmed' or f.load_id is not null or f.external_history_group_id is not null or f.current_delivery_attempt_id is not null))
  or exists(select 1 from public.current_load_items where fiscal_document_id=any(v_ids))
  or exists(select 1 from public.current_dispatch_stop_documents d join public.dispatch_stops s on s.id=d.dispatch_stop_id
   join public.dispatch_trips t on t.id=s.dispatch_trip_id where d.fiscal_document_id=any(v_ids)
    and(d.tenant_id is distinct from v_tenant or s.tenant_id is distinct from v_tenant or t.tenant_id is distinct from v_tenant
     or t.status not in('cancelled','completed','delivered','finished'))) then
  raise exception 'external_history_document_selection_changed' using errcode='23514';end if;
 select jsonb_agg(jsonb_build_object('id',id,'invoice_number',invoice_number,'remitter',remitter,
  'recipient',recipient,'recipient_city',recipient_city,'recipient_state',recipient_state) order by id)
 into v_snapshot from public.fiscal_documents where tenant_id=v_tenant and id=any(v_ids);
 v_response:=jsonb_build_object('mode','external_history','group_id',v_group,'tenant_id',v_tenant,'actor_id',v_actor,
  'request_id',v_request,'document_ids',v_ids,'document_count',cardinality(v_ids));
 insert into public.external_delivery_history_groups(id,tenant_id,actor_id,request_id,label,external_reference,document_ids,documents_snapshot,payload_hash,response)
 values(v_group,v_tenant,v_actor,v_request,v_label,v_reference,v_ids,v_snapshot,v_hash,v_response);
 update public.fiscal_documents set external_history_group_id=v_group where tenant_id=v_tenant and id=any(v_ids);
 return v_response;
exception when lock_not_available then raise exception 'external_history_concurrent_change' using errcode='40001';
end;$fn$;

commit;

-- Administrative approval of an undelivered note may precede a customer visit.
-- The exception is bound to this administrator's approved event and immutable request.
-- No arrival/departure, proof, role, tenant, fiscal or completed-result guard is removed.
CREATE OR REPLACE FUNCTION public.record_operation_document_outcome(_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tenant uuid;v_load uuid;v_doc uuid;v_stop uuid;v_request uuid;v_actor uuid:=auth.uid();v_trip uuid;
 v_outcome text;v_reason text;v_receiver text;v_time timestamptz;v_key text;v_hash text;v_context jsonb;v_result jsonb;
 v_cache public.idempotency_keys%rowtype;v_fd public.fiscal_documents%rowtype;v_s public.dispatch_stops%rowtype;
 v_event uuid;v_history uuid;v_pod uuid;v_stop_result text;
begin
 if _payload ? 'correction_of' or _payload ? 'returned_items' then raise exception 'operation_outcome_requires_correction_api' using errcode='22023';end if;
 if jsonb_typeof(_payload) is distinct from 'object' or octet_length(_payload::text)>16384 then raise exception 'invalid_operation_outcome' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(_payload) p where p.key in('tenant_id','load_id','document_id','stop_id','request_id','occurred_at','outcome','reason','receiver_name','revision')
  and jsonb_typeof(p.value)<>'string') or coalesce(_payload->>'occurred_at','')!~*'(Z|[+-][0-9]{2}:[0-9]{2})$' then
  raise exception 'invalid_operation_outcome' using errcode='22023';end if;
 v_tenant:=(_payload->>'tenant_id')::uuid;v_load:=(_payload->>'load_id')::uuid;v_doc:=(_payload->>'document_id')::uuid;
 v_stop:=(_payload->>'stop_id')::uuid;v_request:=(_payload->>'request_id')::uuid;v_time:=(_payload->>'occurred_at')::timestamptz;
 v_outcome:=_payload->>'outcome';v_reason:=btrim(_payload->>'reason');v_receiver:=nullif(btrim(_payload->>'receiver_name'),'');
 if v_actor is null or not coalesce(public.is_tenant_operator_or_admin(v_tenant),false) then raise exception 'not_authorized' using errcode='42501';end if;
 if v_load is null or v_doc is null or v_stop is null or v_request is null or v_time is null or not isfinite(v_time)
  or v_outcome is null or v_outcome not in('delivered','returned','refused','failed','not_delivered')
  or coalesce(length(v_reason),0)<5 or length(v_reason)>2000
  or (v_outcome='delivered' and (coalesce(length(v_receiver),0)<2 or length(v_receiver)>160))
  or coalesce(_payload->>'revision','')!~'^[0-9a-f]{64}$' then raise exception 'invalid_operation_outcome' using errcode='22023';end if;
 v_key:='record_operation_document_outcome:'||v_actor::text||':'||v_request::text;
 v_hash:=encode(sha256(convert_to((_payload-'request_id')::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtext('record_operation_document_outcome'),hashtext(v_tenant::text||':'||v_key));
 perform tenant_id from public.tenant_memberships where tenant_id=v_tenant and user_id=v_actor and active and role::text in('owner','admin','operator') for share nowait;
 if not found then raise exception 'not_authorized' using errcode='42501';end if;
 select * into v_cache from public.idempotency_keys where tenant_id=v_tenant and key_value=v_key;
 if found then
  if v_cache.operation is distinct from 'record_operation_document_outcome' or v_cache.payload_hash is distinct from v_hash then raise exception 'operation_outcome_key_mismatch' using errcode='22023';end if;
  if v_cache.response_body->>'request_id' is distinct from v_request::text then raise exception 'operation_outcome_reconciliation_required' using errcode='23514';end if;
  return v_cache.response_body;
 end if;
 select trip_id into v_trip from public.loads where id=v_load and tenant_id=v_tenant;
 if v_trip is null then raise exception 'operation_outcome_requires_started_trip' using errcode='23514';end if;
 perform public._lock_delivery_trip_graph(v_tenant,v_trip);
 if not exists(select 1 from public.dispatch_trips where id=v_trip and actual_start_at is not null and status in('in_transit','in_progress')) then
  raise exception 'operation_outcome_requires_started_trip' using errcode='23514';end if;
 v_context:=public._operation_document_context(v_tenant,v_load,v_doc);
 if v_context is null or encode(sha256(convert_to(v_context::text,'UTF8')),'hex') is distinct from _payload->>'revision' then
  raise exception 'operation_outcome_context_changed' using errcode='40001';end if;
 select * into strict v_fd from public.fiscal_documents where id=v_doc and tenant_id=v_tenant;
 select * into v_s from public.dispatch_stops where id=v_stop and dispatch_trip_id=v_trip and tenant_id=v_tenant;
 if not found or not exists(select 1 from public.dispatch_stop_documents where dispatch_stop_id=v_stop and fiscal_document_id=v_doc and load_id=v_load and tenant_id=v_tenant) then
  raise exception 'operation_outcome_invalid_stop' using errcode='23514';end if;
 if v_s.status is null or v_s.status=any(public.stop_terminal_statuses()) or
  (v_s.actual_arrival_at is null and not (
   v_outcome='not_delivered' and v_s.status='pending'
   and exists(select 1 from public.tenant_memberships where tenant_id=v_tenant and user_id=v_actor and active and role::text in('owner','admin'))
   and exists(select 1 from public.operational_events e where e.id::text=_payload->>'redelivery_approval_event_id'
    and e.tenant_id=v_tenant and e.load_id=v_load and e.fiscal_document_id=v_doc
    and e.dispatch_trip_id=v_trip and e.dispatch_stop_id=v_stop and e.resolved_at is not null
    and e.payload->>'source' in('driver_app','operation') and e.report_details->>'event_subtype'='solicitar_reentrega'
    and e.report_details->>'approval_granted'='true' and e.report_details->>'approval_actor_id'=v_actor::text
    and e.report_details->>'approval_request_id'=v_request::text)
  )) then
  raise exception 'operation_outcome_requires_arrival' using errcode='23514';end if;
 if v_time<coalesce(v_s.actual_arrival_at,(select actual_start_at from public.dispatch_trips where id=v_trip and tenant_id=v_tenant)) or v_time>clock_timestamp()+interval '2 minutes' then raise exception 'operation_outcome_invalid_time' using errcode='22023';end if;
 if v_fd.status in('delivered','partial_delivery','returned','refused','failed','cancelled','not_delivered') or exists(select 1 from public.active_delivery_document_outcomes h where h.fiscal_document_id=v_doc and h.dispatch_stop_id=v_stop) then
  raise exception 'operation_outcome_requires_correction' using errcode='23514';end if;
 perform id from public.current_load_items where fiscal_document_id=v_doc order by id for share nowait;
 if not exists(select 1 from public.current_load_items where fiscal_document_id=v_doc and load_id=v_load and tenant_id=v_tenant)
  or exists(select 1 from public.current_load_items where fiscal_document_id=v_doc and (load_id<>v_load or tenant_id<>v_tenant)) then
  raise exception 'operation_outcome_invalid_items' using errcode='23514';end if;
 perform id from public.proof_of_delivery where fiscal_document_id=v_doc order by id for update nowait;
 if exists(select 1 from public.proof_of_delivery where fiscal_document_id=v_doc and (tenant_id<>v_tenant or (is_active and (status not in('pending','missing')
  or storage_path is not null or photo_url is not null or signature_url is not null or received_at is not null or metadata<>'{}'::jsonb
  or dispatch_stop_id is not null and dispatch_stop_id<>v_stop or dispatch_trip_id is not null and dispatch_trip_id<>v_trip)))) then
  raise exception 'operation_outcome_proof_requires_review' using errcode='23514';end if;
 insert into public.dispatch_events(tenant_id,dispatch_trip_id,dispatch_stop_id,event_type,notes,payload,created_by,event_at)
  values(v_tenant,v_trip,v_stop,'operation_document_outcome',v_reason,jsonb_build_object('source','operation','document_id',v_doc,
   'outcome',v_outcome,'occurred_at',v_time,'request_id',v_request,'manual_attestation',true),v_actor,clock_timestamp()) returning id into v_event;
 if v_outcome='delivered' then
  v_pod:=public._prepare_delivery_proof(v_tenant,v_doc,v_trip,v_stop);
  update public.proof_of_delivery set load_id=v_load,dispatch_trip_id=v_trip,dispatch_stop_id=v_stop,
   proof_type='manual_receipt',status='pending',receiver_name=v_receiver,
   metadata=jsonb_build_object('source','operation','manual_attestation',true,'attested_at',v_time,'event_id',v_event,'reason',v_reason),
   created_by=v_actor,updated_at=clock_timestamp() where id=v_pod;
 end if;
 update public.fiscal_documents set status=v_outcome,delivery_meta=coalesce(delivery_meta,'{}'::jsonb)||jsonb_build_object(
  'ne',v_outcome<>'delivered','ne_reason',case when v_outcome<>'delivered' then v_reason else '' end,
  'delivery_at',case when v_outcome='delivered' then to_jsonb(v_time) else 'null'::jsonb end,
  'ne_at',case when v_outcome<>'delivered' then to_jsonb(v_time) else 'null'::jsonb end),updated_at=clock_timestamp() where id=v_doc;
 v_history:=public._snapshot_delivery_document_outcome(v_event,v_doc,'operation',v_time);
 perform public._log_entity_audit(v_tenant,'fiscal_document',v_doc,'operation_delivery_outcome',to_jsonb(v_fd),
  jsonb_build_object('status',v_outcome,'history_id',v_history,'event_id',v_event),'operation_document_outcome');
 select public._delivery_result_from_statuses(array_agg(case when f.status='not_delivered' then 'failed' else f.status end)) into v_stop_result
  from public.dispatch_stop_documents d join public.delivery_allocation_documents f on f.allocation_id=d.id where d.dispatch_stop_id=v_stop;
 if v_stop_result is not null then
  update public.dispatch_stops set status=v_stop_result,updated_at=clock_timestamp() where id=v_stop;
  -- Do not invent a departure time: document confirmation is not physical departure.
  perform public._derive_driver_delivery_result(v_tenant,v_trip);
 end if;
 v_result:=jsonb_build_object('request_id',v_request,'tenant_id',v_tenant,'load_id',v_load,'document_id',v_doc,'stop_id',v_stop,
  'outcome',v_outcome,'event_id',v_event,'history_id',v_history,'pod_id',v_pod,'proof_pending',v_outcome='delivered',
  'stop_status',(select status from public.dispatch_stops where id=v_stop),'trip_completed',(select status='completed' from public.dispatch_trips where id=v_trip));
 insert into public.idempotency_keys(tenant_id,key_value,operation,idempotency_key,payload_hash,result_id,response_body)
  values(v_tenant,v_key,'record_operation_document_outcome',v_request::text,v_hash,v_history,v_result);
 return v_result;
exception when lock_not_available then raise exception 'operation_outcome_concurrent_change' using errcode='40001';
end;
$function$
;
CREATE OR REPLACE FUNCTION public.approve_driver_redelivery_v1(_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t uuid;v_event uuid;request uuid;reason text;c jsonb;r jsonb;native jsonb;v_hash text;n jsonb;v_trip uuid;
 previous private.driver_redelivery_approvals%rowtype;doc uuid;source_load uuid;
begin
 if jsonb_typeof(_payload) is distinct from 'object' or octet_length(_payload::text)>131072
  or exists(select 1 from jsonb_object_keys(_payload) k where k not in('tenant_id','event_id','request_id','revision','reason','items','confirmed_not_delivered')) then
  raise exception 'invalid_redelivery_approval' using errcode='22023';end if;
 t:=(_payload->>'tenant_id')::uuid;v_event:=(_payload->>'event_id')::uuid;request:=(_payload->>'request_id')::uuid;reason:=btrim(_payload->>'reason');
 if auth.uid() is null or not coalesce(private.is_request_tenant_member(t),false)
  or not exists(select 1 from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active and role::text in('owner','admin')) then
  raise exception 'not_authorized' using errcode='42501';end if;
 if t is null or v_event is null or request is null or _payload->'confirmed_not_delivered' is distinct from 'true'::jsonb or length(coalesce(reason,'')) not between 5 and 2000
  or coalesce(_payload->>'revision','')!~'^[a-f0-9]{64}$' or jsonb_typeof(_payload->'items') is distinct from 'array' then
  raise exception 'invalid_redelivery_approval' using errcode='22023';end if;
 v_hash:=encode(sha256(convert_to((_payload-'request_id')::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtext('approve_driver_redelivery'),hashtext(t::text||':'||v_event::text));
 perform tenant_id from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active and role::text in('owner','admin') for share nowait;
 if not found then raise exception 'not_authorized' using errcode='42501';end if;
 select * into previous from private.driver_redelivery_approvals a where a.event_id=v_event and a.tenant_id=t;
 if found then
  if previous.request_id is distinct from request or previous.actor_id is distinct from auth.uid() or previous.payload_hash is distinct from v_hash then
   raise exception 'redelivery_request_already_approved' using errcode='40001';end if;
  return previous.result;
 end if;
 perform id from public.operational_events where id=v_event and tenant_id=t for update nowait;
 select dispatch_trip_id into v_trip from public.operational_events where id=v_event and tenant_id=t;
 if v_trip is not null then perform public._lock_delivery_trip_graph(t,v_trip);end if;
 c:=public.get_driver_redelivery_approval_context_v1(t,v_event);
 if c->>'revision' is distinct from _payload->>'revision' then raise exception 'redelivery_context_changed' using errcode='40001';end if;
 if not coalesce((c->>'can_approve')::boolean,false) then raise exception '%',coalesce(c->>'blocking_reason','redelivery_approval_blocked') using errcode='23514';end if;
 doc:=(c->>'document_id')::uuid;source_load:=(c->>'load_id')::uuid;
 -- Resolve the request in the same transaction; a failed release rolls this back.
 update public.operational_events set resolved_at=clock_timestamp(),resolution='Reentrega autorizada. Nota liberada para nova carga. '||reason,
  report_details=coalesce(report_details,'{}'::jsonb)||jsonb_build_object('approval_granted',true,'approval_actor_id',auth.uid(),'approval_request_id',request)
  where id=v_event and tenant_id=t;
 if c->>'mode'='whole_document' then
  -- Explicit human attestation, not a simulated driver delivery or a retroactive arrival.
  n:=public.get_operation_document_context(t,source_load,doc);
  perform public.record_operation_document_outcome(jsonb_build_object('tenant_id',t,'load_id',source_load,'document_id',doc,
   'stop_id',c->>'stop_id','request_id',request,'revision',n->>'revision','outcome','not_delivered',
   'redelivery_approval_event_id',v_event,
   'reason',reason,'receiver_name','',
   'occurred_at',clock_timestamp()));
 end if;
 n:=public.get_redelivery_context(t,doc);
 native:=public.request_document_redelivery(jsonb_build_object('tenant_id',t,'document_id',doc,'request_id',request,
   'reason',reason,'revision',n->>'revision','items',_payload->'items'));
 if not exists(select 1 from public.fiscal_documents where id=doc and tenant_id=t and load_id is null and status='confirmed') then
  raise exception 'redelivery_release_not_confirmed' using errcode='23514';end if;
 r:=jsonb_build_object('tenant_id',t,'actor_id',auth.uid(),'event_id',v_event,'request_id',request,'document_id',doc,
  'source_load_id',source_load,'status','approved','available_for_planning',true,'load_id',null,'native_result',native);
 insert into private.driver_redelivery_approvals(event_id,tenant_id,actor_id,request_id,payload_hash,result)
  values(v_event,t,auth.uid(),request,v_hash,r);
 perform public._log_entity_audit(t,'operational_event',v_event,'approve_redelivery_request',c,r,'approve_driver_redelivery_v1');
 return r;
exception when lock_not_available then raise exception 'redelivery_concurrent_change' using errcode='40001';
end;$function$
;
notify pgrst,'reload schema';


CREATE OR REPLACE FUNCTION public.driver_correct_delivery_outcome_v1(_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_evidence jsonb;v_photos jsonb;v_photo text;v_prefix text;v_tenant uuid;v_load uuid;v_doc uuid;v_stop uuid;v_previous uuid;v_request uuid;v_actor uuid:=auth.uid();v_trip uuid;
 v_outcome text;v_reason text;v_receiver text;v_time timestamptz;v_key text;v_hash text;v_context jsonb;v_result jsonb;
 v_cache public.idempotency_keys%rowtype;v_fd public.fiscal_documents%rowtype;v_s public.dispatch_stops%rowtype;
 v_h public.delivery_document_outcomes%rowtype;v_settlement public.driver_settlements%rowtype;
 v_operational uuid;v_event uuid;v_history uuid;v_correction uuid;v_pod uuid;v_stop_result text;v_snapshot jsonb;
 v_items jsonb;v_item record;v_quantity numeric;v_returned numeric:=0;v_total numeric;v_trip_row public.dispatch_trips%rowtype;
begin
 if jsonb_typeof(_payload) is distinct from 'object' or octet_length(_payload::text)>131072 then raise exception 'invalid_operation_correction' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(_payload) p where p.key not in('tenant_id','load_id','document_id','stop_id','request_id','occurred_at','outcome','reason','receiver_name','revision','correction_of','returned_items','photo_paths','entry_mode','delivery_date','receiver_document','receipt_evidence')
  or (p.key not in('returned_items','photo_paths','receipt_evidence') and jsonb_typeof(p.value)<>'string'))
  or coalesce(_payload->>'occurred_at','')!~*'(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'invalid_operation_correction' using errcode='22023';end if;
 v_tenant:=(_payload->>'tenant_id')::uuid;v_load:=(_payload->>'load_id')::uuid;v_doc:=(_payload->>'document_id')::uuid;
 v_stop:=(_payload->>'stop_id')::uuid;v_previous:=(_payload->>'correction_of')::uuid;v_request:=(_payload->>'request_id')::uuid;
 v_time:=(_payload->>'occurred_at')::timestamptz;v_outcome:=_payload->>'outcome';v_reason:=btrim(_payload->>'reason');
 v_receiver:=nullif(btrim(_payload->>'receiver_name'),'');v_items:=coalesce(_payload->'returned_items','{}'::jsonb);
 perform public._lock_driver_delivery_stop(v_stop);
 if not private.driver_delivery_correction_allowed(v_tenant,v_load,v_doc,v_stop) then raise exception 'not_authorized' using errcode='42501';end if;
 if v_load is null or v_doc is null or v_stop is null or v_previous is null or v_request is null or v_time is null or not isfinite(v_time)
  or v_outcome is null or v_outcome not in('delivered','partial_delivery','returned','refused','failed','not_delivered')
  or coalesce(length(v_reason),0)<5 or length(v_reason)>2000 or jsonb_typeof(v_items) is distinct from 'object'
  or (v_outcome in('delivered','partial_delivery') and (coalesce(length(v_receiver),0)<2 or length(v_receiver)>160))
  or coalesce(_payload->>'revision','')!~'^[0-9a-f]{64}$' then raise exception 'invalid_operation_correction' using errcode='22023';end if;
 v_photos:=coalesce(_payload->'photo_paths','[]'::jsonb);
 if jsonb_typeof(v_photos)<>'array' or jsonb_array_length(v_photos)>5 then raise exception 'invalid_correction_photos' using errcode='22023';end if;
 if _payload ? 'delivery_date' then
  if (_payload->>'delivery_date')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (_payload->>'delivery_date')::date>(clock_timestamp() at time zone 'America/Sao_Paulo')::date then raise exception 'invalid_delivery_date' using errcode='22023';end if;
  v_time:=(_payload->>'delivery_date')::date::timestamp at time zone 'America/Sao_Paulo';
 end if;
 if v_time>clock_timestamp() or coalesce(_payload->>'entry_mode','') not in('all_delivered','event') then raise exception 'invalid_correction_mode_or_date' using errcode='22023';end if;
 if v_outcome='delivered' and _payload->>'entry_mode'='all_delivered' and jsonb_array_length(v_photos)=0 then raise exception 'Fotografe o canhoto desta nota' using errcode='22023';end if;
 v_prefix:=v_tenant::text||'/deliveries/'||(select dispatch_trip_id from public.dispatch_stops where id=v_stop)::text||'/'||v_stop::text||'/';
 for v_photo in select value from jsonb_array_elements_text(v_photos) loop
  if exists(select 1 from public.proof_of_delivery p where p.tenant_id=v_tenant and p.fiscal_document_id<>v_doc and (p.storage_path=v_photo or p.metadata->'photo_paths' ? v_photo)) then raise exception 'Cada nota deve ter seu próprio canhoto' using errcode='23514';end if;
  if v_photo is null or position('..' in v_photo)>0 or left(v_photo,length(v_prefix))<>v_prefix or not exists(select 1 from storage.objects where bucket_id='receipts' and name=v_photo) then raise exception 'Comprovante fora desta entrega' using errcode='42501';end if;
 end loop;
 v_key:='driver_correct_delivery_outcome_v1:'||v_actor::text||':'||v_request::text;
 v_hash:=encode(sha256(convert_to((_payload-'request_id')::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtext('driver_correct_delivery_outcome_v1'),hashtext(v_tenant::text||':'||v_key));
 perform tenant_id from public.tenant_memberships where tenant_id=v_tenant and user_id=v_actor and active and role::text='driver' for share nowait;
 if not found then raise exception 'not_authorized' using errcode='42501';end if;
 select * into v_cache from public.idempotency_keys where tenant_id=v_tenant and key_value=v_key;
 if found then
  if v_cache.operation is distinct from 'driver_correct_delivery_outcome_v1' or v_cache.payload_hash is distinct from v_hash then raise exception 'operation_correction_key_mismatch' using errcode='22023';end if;
  if v_cache.response_body->>'request_id' is distinct from v_request::text then raise exception 'operation_correction_reconciliation_required' using errcode='23514';end if;
  return v_cache.response_body||jsonb_build_object('replayed',true);
 end if;
 select trip_id into v_trip from public.loads where id=v_load and tenant_id=v_tenant;
 if v_trip is null then raise exception 'operation_correction_requires_recorded_trip' using errcode='23514';end if;
 select * into v_trip_row from public._lock_delivery_trip_graph(v_tenant,v_trip);
 if v_trip_row.actual_start_at is null or v_trip_row.status is null or v_trip_row.status not in('in_transit','in_progress','completed') then
  raise exception 'operation_correction_requires_recorded_trip' using errcode='23514';end if;
 -- Lock the existing financial record before comparing the context revision.
 select * into v_settlement from public.driver_settlements where tenant_id=v_tenant and dispatch_trip_id=v_trip for update nowait;
 v_context:=public._operation_document_context(v_tenant,v_load,v_doc);
 if v_context is null or encode(sha256(convert_to(v_context::text,'UTF8')),'hex') is distinct from _payload->>'revision' then
  raise exception 'operation_correction_context_changed' using errcode='40001';end if;
 select * into strict v_fd from public.fiscal_documents where id=v_doc and tenant_id=v_tenant;
 select * into v_h from public.active_delivery_document_outcomes where id=v_previous and fiscal_document_id=v_doc and tenant_id=v_tenant
  and load_id=v_load and dispatch_stop_id=v_stop and dispatch_trip_id=v_trip;
 if not found or (select count(*) from public.active_delivery_document_outcomes where dispatch_stop_document_id=v_h.dispatch_stop_document_id)<>1 then
  raise exception 'operation_correction_requires_current_outcome' using errcode='23514';end if;
 select * into strict v_s from public.dispatch_stops where id=v_stop and tenant_id=v_tenant and dispatch_trip_id=v_trip;
 if _payload->>'entry_mode' is distinct from (select coalesce(e.payload->>'entry_mode',e.payload#>>'{delivery_request,details,entry_mode}','all_delivered') from public.dispatch_events e where e.id=v_h.event_id and e.tenant_id=v_tenant) then raise exception 'correction_entry_mode_changed' using errcode='22023';end if;
 v_evidence:=_payload->'receipt_evidence';
 if v_evidence is null then
  select coalesce(jsonb_object_agg(m.key,m.value),'{}'::jsonb) into v_evidence from public.current_delivery_proofs p
   cross join lateral jsonb_each(p.metadata) m where p.tenant_id=v_tenant and p.fiscal_document_id=v_doc and jsonb_array_length(v_photos)>0 and m.key like 'receipt\_%' escape '\';
 end if;
 if jsonb_typeof(v_evidence) is distinct from 'object' or exists(select 1 from jsonb_object_keys(v_evidence) k where k not in(
  'receipt_original_path','receipt_processed_path','receipt_thumbnail_path','receipt_original_hash','receipt_processed_hash','receipt_thumbnail_hash',
  'receipt_scan_mode','receipt_scan_quality','receipt_quality_policy','receipt_crop','receipt_corners','receipt_rotation','receipt_quality_confirmed','receipt_thumbnail_omitted','receipt_thumbnail_omission_code')) then raise exception 'invalid_correction_receipt_metadata' using errcode='22023';end if;
 for v_photo in select value from jsonb_each_text(v_evidence) where key in('receipt_original_path','receipt_processed_path','receipt_thumbnail_path') and value is not null loop
  if left(v_photo,length(v_prefix))<>v_prefix or position('..' in v_photo)>0 or not exists(select 1 from storage.objects where bucket_id='receipts' and name=v_photo) then raise exception 'Canhoto fora desta entrega' using errcode='42501';end if;
 end loop;
 if nullif(v_evidence->>'receipt_processed_path','') is not null and v_evidence->>'receipt_processed_path' is distinct from v_photos->>0 then raise exception 'Canhoto incompatível com a foto da nota' using errcode='22023';end if;
 select (payload->>'operational_event_id')::uuid into v_operational from public.dispatch_events where id=v_h.event_id and tenant_id=v_tenant;
 if v_operational is null or not exists(select 1 from public.operational_events where id=v_operational and tenant_id=v_tenant) then raise exception 'delivery_correction_original_event_missing' using errcode='23514';end if;
 -- A reported calendar day is separate from arrival and registration clocks.
 -- The driver may correct a later-entered report without fabricating GPS/arrival.
 if not (_payload ? 'delivery_date') then raise exception 'Informe a data da entrega' using errcode='22023';end if;
 perform id from public.current_load_items where fiscal_document_id=v_doc order by id for share nowait;
 if not exists(select 1 from public.current_load_items where fiscal_document_id=v_doc and load_id=v_load and tenant_id=v_tenant)
  or exists(select 1 from public.current_load_items where fiscal_document_id=v_doc and (load_id is distinct from v_load or tenant_id is distinct from v_tenant or quantity is null or quantity<=0)) then
  raise exception 'operation_correction_invalid_items' using errcode='23514';end if;
 for v_item in select key,value from jsonb_each(v_items) loop
  if v_item.key!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or jsonb_typeof(v_item.value)<>'number' then
   raise exception 'operation_correction_invalid_quantities' using errcode='22023';end if;
  select quantity into v_quantity from public.current_load_items where id=v_item.key::uuid and fiscal_document_id=v_doc and tenant_id=v_tenant and load_id=v_load;
  if not found or (v_item.value::text)::numeric<=0 or (v_item.value::text)::numeric>v_quantity then raise exception 'operation_correction_invalid_quantities' using errcode='22023';end if;
  v_returned:=v_returned+(v_item.value::text)::numeric;
 end loop;
 select sum(quantity) into v_total from public.current_load_items where fiscal_document_id=v_doc and load_id=v_load and tenant_id=v_tenant;
 if (v_outcome='partial_delivery' and (v_returned<=0 or v_returned>=v_total)) or (v_outcome<>'partial_delivery' and v_items<>'{}'::jsonb) then
  raise exception 'operation_correction_invalid_quantities' using errcode='22023';end if;
 v_snapshot:=case when v_settlement.id is null then '{}'::jsonb else jsonb_build_object('settlement',to_jsonb(v_settlement),
  'items',coalesce((select jsonb_agg(to_jsonb(x) order by id) from public.driver_settlement_items x where settlement_id=v_settlement.id),'[]'::jsonb),
  'payments',coalesce((select jsonb_agg(to_jsonb(x) order by id) from public.driver_settlement_payments x where settlement_id=v_settlement.id),'[]'::jsonb)) end;
 insert into public.dispatch_events(tenant_id,dispatch_trip_id,dispatch_stop_id,event_type,notes,payload,created_by,event_at)
  values(v_tenant,v_trip,v_stop,'operation_document_correction',v_reason,jsonb_build_object('source','operation','initiator','driver_app','entry_mode',_payload->>'entry_mode','document_id',v_doc,
   'delivery_date',_payload->>'delivery_date','delivery_date_precision','day','delivery_recorded_at',clock_timestamp(),
   'operational_event_id',v_operational,'correction_of',v_previous,'outcome',v_outcome,'occurred_at',v_time,'request_id',v_request,'returned_items',v_items),v_actor,clock_timestamp()) returning id into v_event;
 perform public._apply_delivery_admin_patch(v_tenant,v_doc,'{"rec_canhoto":false}'::jsonb,v_reason,v_request,'outcome_correction',v_event);
 update public.proof_of_delivery set is_active=false,retired_event_id=v_event,retired_at=clock_timestamp(),updated_at=clock_timestamp()
  where tenant_id=v_tenant and fiscal_document_id=v_doc and is_active;
 if v_outcome in('delivered','partial_delivery') then
  v_pod:=public._prepare_delivery_proof(v_tenant,v_doc,v_trip,v_stop);
  update public.proof_of_delivery set proof_type='receiver_confirmation',status=case when jsonb_array_length(v_photos)>0 then 'uploaded' else 'missing' end,storage_bucket='receipts',storage_path=v_photos->>0,receiver_name=v_receiver,receiver_document=nullif(_payload->>'receiver_document',''),received_at=v_time,
   metadata=jsonb_build_object('source','operation','initiator','driver_app','photo_paths',v_photos,'signature_path',null,'delivery_date',_payload->>'delivery_date','delivery_date_precision','day','delivery_recorded_at',clock_timestamp(),'captured_at',clock_timestamp(),'captured_at_source','server_registration','attested_at',v_time,'event_id',v_event,'reason',v_reason,'correction_of',v_previous,'returned_items',v_items)||v_evidence,
   created_by=v_actor,updated_at=clock_timestamp() where id=v_pod;
 end if;
 update public.fiscal_documents set status=v_outcome,delivery_meta=coalesce(delivery_meta,'{}'::jsonb)||jsonb_build_object(
  'ne',v_outcome<>'delivered','ne_reason',case when v_outcome<>'delivered' then v_reason else '' end,
  'delivery_at',case when v_outcome in('delivered','partial_delivery') then to_jsonb(v_time) else 'null'::jsonb end,
  'ne_at',case when v_outcome<>'delivered' then to_jsonb(v_time) else 'null'::jsonb end,
  'correction_of',v_previous,'returned_items',v_items)||case when v_outcome in('delivered','partial_delivery') then
   jsonb_build_object('delivered_at',v_time,'delivery_date',_payload->>'delivery_date','delivery_date_precision','day','delivery_recorded_at',clock_timestamp()) else '{}'::jsonb end,updated_at=clock_timestamp() where id=v_doc;
 v_history:=public._snapshot_delivery_document_outcome(v_event,v_doc,'operation',v_time);
 insert into public.delivery_document_corrections(tenant_id,previous_outcome_id,corrected_outcome_id,financial_snapshot)
  values(v_tenant,v_previous,v_history,v_snapshot) returning id into v_correction;
 select public._delivery_result_from_statuses(array_agg(f.status)) into v_stop_result
  from public.dispatch_stop_documents d join public.delivery_allocation_documents f on f.allocation_id=d.id where d.dispatch_stop_id=v_stop;
 if v_stop_result is not null then update public.dispatch_stops set status=v_stop_result,updated_at=clock_timestamp() where id=v_stop;end if;
 perform public._derive_corrected_delivery_result(v_tenant,v_trip,v_event);
 if v_settlement.id is not null then
  -- Metadata flag only: retain approved/paid amounts, items, payments and snapshots.
  update public.driver_settlements set needs_recalculation=true,recalculation_reason='delivery_outcome_correction',source_updated_at=clock_timestamp() where id=v_settlement.id;
  perform public._log_settlement_event(v_settlement.id,'delivery_outcome_corrected',v_settlement.status,v_settlement.status,v_reason,
   jsonb_build_object('document_id',v_doc,'correction_id',v_correction,'previous_outcome_id',v_previous,'corrected_outcome_id',v_history,'financial_review_required',true));
 end if;
 perform public._log_entity_audit(v_tenant,'fiscal_document',v_doc,'operation_delivery_correction',to_jsonb(v_fd),
  jsonb_build_object('status',v_outcome,'history_id',v_history,'event_id',v_event,'correction_id',v_correction),'operation_document_correction');
 v_result:=jsonb_build_object('operational_event_id',v_operational,'replayed',false,'request_id',v_request,'tenant_id',v_tenant,'load_id',v_load,'document_id',v_doc,'stop_id',v_stop,
  'outcome',v_outcome,'correction_of',v_previous,'correction_id',v_correction,'event_id',v_event,'history_id',v_history,'pod_id',v_pod,
  'proof_pending',v_outcome in('delivered','partial_delivery') and jsonb_array_length(v_photos)=0,'financial_review_required',v_settlement.id is not null,
  'stop_status',(select status from public.dispatch_stops where id=v_stop),'trip_completed',(select status='completed' from public.dispatch_trips where id=v_trip));
 insert into public.idempotency_keys(tenant_id,key_value,operation,idempotency_key,payload_hash,result_id,response_body)
  values(v_tenant,v_key,'driver_correct_delivery_outcome_v1',v_request::text,v_hash,v_correction,v_result);
 return v_result;
exception when lock_not_available then raise exception 'operation_correction_concurrent_change' using errcode='40001';
end;
$function$;
revoke all on function public.driver_correct_delivery_outcome_v1(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.driver_correct_delivery_outcome_v1(jsonb) to authenticated;

set local lock_timeout='3s';
set local statement_timeout='30s';
-- Preserve original planning writers; add a private attach-only running path.
do $guard$ begin
 if (select md5(prosrc) from pg_proc where oid='public._assert_load_replanning_graph(uuid,uuid[])'::regprocedure) is distinct from '23e57221ae54bc29e5c110e272d87c13' then raise exception 'running_note_source_changed: _assert_load_replanning_graph';end if;
 if (select md5(prosrc) from pg_proc where oid='public._change_load_documents(uuid,uuid,uuid[],text,jsonb,text,text)'::regprocedure) is distinct from '53568f53f34591ab008169a07da6f540' then raise exception 'running_note_source_changed: _change_load_documents';end if;
 if (select md5(prosrc) from pg_proc where oid='public._lock_load_document_graph(uuid,uuid)'::regprocedure) is distinct from '55c6b7557db1690c3b87de5e6d81cf1f' then raise exception 'running_note_source_changed: _lock_load_document_graph';end if;
 if (select md5(prosrc) from pg_proc where oid='public.change_load_documents(jsonb)'::regprocedure) is distinct from 'c78861b203701e2bf2368ac1e43323eb' then raise exception 'running_note_source_changed: change_load_documents';end if;
 if (select md5(prosrc) from pg_proc where oid='public.change_load_documents_v2(jsonb)'::regprocedure) is distinct from '3c0a0383e8d60401e0b448a72e544822' then raise exception 'running_note_source_changed: change_load_documents_v2';end if;
 if (select md5(prosrc) from pg_proc where oid='public.get_load_document_change_context(uuid,uuid,uuid[])'::regprocedure) is distinct from 'b398618da46f826f0f0bd59e352fce20' then raise exception 'running_note_source_changed: get_load_document_change_context';end if;
end $guard$;
CREATE OR REPLACE FUNCTION private.assert_running_note_graph_v1(_tenant_id uuid, _load_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_roots uuid[];v_loads uuid[];v_count int;
begin
  if cardinality(_load_ids)<>1 or not exists(select 1 from public.loads l join public.dispatch_trips t on t.id=l.trip_id and t.tenant_id=l.tenant_id where l.id=_load_ids[1] and l.tenant_id=_tenant_id and l.status in('in_transit','partial_delivery') and t.status in('in_transit','in_progress') and t.actual_start_at is not null and t.actual_end_at is null and l.driver_id is not distinct from t.driver_id and l.vehicle_id is not distinct from t.vehicle_id) then raise exception 'running_note_active_trip_required' using errcode='23514';end if;
  select count(*) into v_count from public.loads where id=any(_load_ids) and tenant_id=_tenant_id;
  if v_count<>cardinality(_load_ids) then raise exception 'load_ownership_mismatch' using errcode='23514';end if;
  select coalesce(array_agg(id),array[]::uuid[]) into v_roots from (
    select trip_id id from public.loads where id=any(_load_ids) and trip_id is not null
    union select x.dispatch_trip_id from public.dispatch_trip_loads x join public.dispatch_trips t on t.id=x.dispatch_trip_id
      where x.load_id=any(_load_ids) and t.status is distinct from 'cancelled'
    union select id from public.dispatch_trips where load_id=any(_load_ids) and status is distinct from 'cancelled'
  ) roots;
  if exists(select 1 from public.dispatch_trips where id=any(v_roots)
    and (tenant_id is distinct from _tenant_id or status not in('planned','in_transit','in_progress') or actual_end_at is not null or (status='planned' and actual_start_at is not null) or (status in('in_transit','in_progress') and actual_start_at is null)))
    or exists(select 1 from public.loads where id=any(_load_ids) and (coalesce(on_hold,false)
      or status is null or status not in('planned','assembling','ready','loading','loaded','divergent','in_transit','partial_delivery'))) then
    raise exception 'load_locked' using errcode='23514';
  end if;
  if exists(select 1 from public.dispatch_trip_loads x left join public.loads l on l.id=x.load_id
    where x.dispatch_trip_id=any(v_roots) and (x.tenant_id is distinct from _tenant_id or l.tenant_id is distinct from _tenant_id
      or l.trip_id is distinct from x.dispatch_trip_id))
    or exists(select 1 from public.loads l where l.id=any(_load_ids) and l.trip_id is not null and not exists(
      select 1 from public.dispatch_trip_loads x where x.load_id=l.id and x.dispatch_trip_id=l.trip_id and x.tenant_id=_tenant_id)) then
    raise exception 'composition_trip_graph_mismatch' using errcode='23514';
  end if;
  select array_agg(distinct id) into v_loads from (
    select unnest(_load_ids) id union select load_id from public.dispatch_trip_loads where dispatch_trip_id=any(v_roots)
  ) all_loads;
  if exists(select 1 from public.current_load_items i left join public.fiscal_documents d on d.id=i.fiscal_document_id
    left join public.loads l on l.id=i.load_id where i.load_id=any(v_loads)
      and (i.tenant_id is distinct from _tenant_id or l.tenant_id is distinct from _tenant_id
        or (i.fiscal_document_id is not null and (d.tenant_id is distinct from _tenant_id or d.load_id is distinct from i.load_id
          or d.document_type is distinct from 'inbound' or d.deleted_at is not null or d.status='deleted')))) then
    raise exception 'composition_document_mismatch' using errcode='23514';
  end if;
  if exists(select 1 from public.current_load_items i join public.dispatch_trip_loads x on x.load_id=i.load_id
    where x.dispatch_trip_id=any(v_roots) and (i.fiscal_document_id is null or (select count(*) from public.current_dispatch_stop_documents d
      join public.dispatch_stops s on s.id=d.dispatch_stop_id where d.fiscal_document_id=i.fiscal_document_id
        and d.tenant_id=_tenant_id and d.load_id=i.load_id and s.dispatch_trip_id=x.dispatch_trip_id)<>1)) then
    raise exception 'composition_stop_coverage_mismatch' using errcode='23514';
  end if;
  if exists(select 1 from public.current_dispatch_stop_documents d join public.dispatch_stops s on s.id=d.dispatch_stop_id
    left join public.fiscal_documents f on f.id=d.fiscal_document_id where s.dispatch_trip_id=any(v_roots)
      and (d.tenant_id is distinct from _tenant_id or s.tenant_id is distinct from _tenant_id or f.tenant_id is distinct from _tenant_id
        or d.load_id is distinct from f.load_id or not exists(select 1 from public.current_load_items i
          join public.dispatch_trip_loads x on x.load_id=i.load_id where i.fiscal_document_id=f.id and i.load_id=d.load_id
            and x.dispatch_trip_id=s.dispatch_trip_id)))
    or exists(select 1 from public.dispatch_stops s where s.dispatch_trip_id=any(v_roots)
      and (s.tenant_id is distinct from _tenant_id or false
        or s.status is null or s.status not in('pending','arrived','delivered','failed','partial_delivery','returned','cancelled')
        or (s.status='pending' and not exists(select 1 from public.current_dispatch_stop_documents where dispatch_stop_id=s.id))
        or (s.status='cancelled' and exists(select 1 from public.current_dispatch_stop_documents where dispatch_stop_id=s.id)))) then
    raise exception 'composition_stop_graph_mismatch' using errcode='23514';
  end if;
  if exists(select 1 from public.current_dispatch_stop_documents d join public.dispatch_stops s on s.id=d.dispatch_stop_id
    where d.fiscal_document_id in(select fiscal_document_id from public.current_load_items where load_id=any(v_loads))
      and not(s.dispatch_trip_id=any(v_roots)) and not exists(select 1 from private.dispatch_trip_cancellations cancellation where cancellation.trip_id=s.dispatch_trip_id)) then
    raise exception 'composition_stop_graph_mismatch' using errcode='23514';
  end if;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.lock_running_note_graph_v1(_tenant_id uuid, _load_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_before jsonb;v_trips uuid[];v_loads uuid[];v_stops uuid[];
begin
 if auth.uid() is null or not coalesce(public.is_tenant_operator_or_admin(_tenant_id),false) then
  raise exception 'not_authorized' using errcode='42501';end if;
 perform tenant_id from public.tenant_memberships where tenant_id=_tenant_id and user_id=auth.uid() and active
  and role::text in('owner','admin','operator') for share nowait;
 if not found then raise exception 'not_authorized' using errcode='42501';end if;
 if _load_id is null then raise exception 'invalid_load' using errcode='22023';end if;
 perform private.assert_running_note_graph_v1(_tenant_id,array[_load_id]);
 v_before:=public._load_replanning_snapshot(_tenant_id,array[_load_id]);
 select coalesce(array_agg((x->>'id')::uuid),array[]::uuid[]) into v_trips from jsonb_array_elements(v_before->'trips') x;
 select array_agg((x->>'id')::uuid) into v_loads from jsonb_array_elements(v_before->'loads') x;
 select coalesce(array_agg((x->>'id')::uuid),array[]::uuid[]) into v_stops from jsonb_array_elements(v_before->'stops') x;
 perform id from public.dispatch_trips where id=any(v_trips) order by id for update nowait;
 perform id from public.dispatch_trip_loads where dispatch_trip_id=any(v_trips) order by load_id,id for update nowait;
 perform id from public.loads where id=any(v_loads) order by id for update nowait;
 perform id from public.dispatch_stops where id=any(v_stops) order by id for update nowait;
 perform id from public.current_dispatch_stop_documents where dispatch_stop_id=any(v_stops) order by id for update nowait;
 perform id from public.fiscal_documents where id in(select (x->>'id')::uuid from jsonb_array_elements(v_before->'documents') x) order by id for update nowait;
 perform id from public.current_load_items where load_id=any(v_loads) order by id for update nowait;
 if public._load_replanning_snapshot(_tenant_id,array[_load_id]) is distinct from v_before then
  raise exception 'composition_concurrent_change' using errcode='40001';end if;
 perform private.assert_running_note_graph_v1(_tenant_id,array[_load_id]);
 return v_before;
exception when lock_not_available then raise exception 'composition_concurrent_change' using errcode='40001';
end;
$function$
;
CREATE OR REPLACE FUNCTION private.attach_running_note_v1(_tenant_id uuid, _load_id uuid, _document_ids uuid[], _action text, _target_stop jsonb, _reason text, _revision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_graph jsonb;v_before jsonb;v_trip uuid;v_stop uuid;v_stops uuid[];v_docs uuid[];v_effective uuid[];v_remaining uuid[];
 v_client uuid;v_lat numeric;v_lng numeric;v_destination text;v_mode text;v_count int;v_items int:=0;
 v_retired uuid[]:=array[]::uuid[];v_cancelled uuid[]:=array[]::uuid[];v_result jsonb;
begin
 if _action is distinct from 'attach' or cardinality(_document_ids)<>1 then raise exception 'running_note_one_inclusion_required' using errcode='22023';end if;
 if _target_stop->>'mode'='new' and coalesce(_target_stop->>'location_source','') not in('map_selected','address_geocoded') then raise exception 'invalid_document_change_location_source' using errcode='22023';end if;
 if _action is null or _action not in('attach','detach') or nullif(btrim(_reason),'') is null or length(_reason)>2000
  or coalesce(cardinality(_document_ids),0)=0 or cardinality(_document_ids)<>(select count(distinct id) from unnest(_document_ids) ids(id)) then
  raise exception 'invalid_document_change' using errcode='22023';end if;
 -- Includes legacy wrappers in the recovery barrier, even without a request key.
 lock table public.idempotency_keys in access share mode;
 select array_agg(id order by id) into v_docs from unnest(_document_ids) ids(id);
 v_graph:=private.lock_running_note_graph_v1(_tenant_id,_load_id);
 select trip_id into v_trip from public.loads where id=_load_id;
 select coalesce(array_agg((x->>'id')::uuid),array[]::uuid[]) into v_stops from jsonb_array_elements(v_graph->'stops') x;
 perform id from public.fiscal_documents where id=any(v_docs) and tenant_id=_tenant_id order by id for update nowait;
 get diagnostics v_count=row_count;
 if v_count<>cardinality(v_docs) then raise exception 'document_ownership_mismatch' using errcode='23514';end if;
 perform id from public.current_load_items where fiscal_document_id=any(v_docs) order by id for update nowait;
 perform id from public.proof_of_delivery where fiscal_document_id=any(v_docs) order by id for update nowait;
 
 -- Lock the fiscal rows in the same transaction; preserve their values and identity.
 perform issued.id from public.fiscal_documents source_doc join public.fiscal_documents issued
  on issued.id=source_doc.cte_emitted_outbound_id and issued.tenant_id=_tenant_id
  where source_doc.id=any(v_docs) and source_doc.tenant_id=_tenant_id order by issued.id for update of issued nowait;
 perform c.id from public.cte_documents c where c.tenant_id=_tenant_id
  and c.id in(select cte_emitted_outbound_id from public.fiscal_documents where id=any(v_docs) and tenant_id=_tenant_id)
  order by c.id for update nowait;
 v_before:=public._load_document_change_snapshot(_tenant_id,_load_id,v_docs);
 if _revision is not null and encode(sha256(convert_to(v_before::text,'UTF8')),'hex') is distinct from _revision then
  raise exception 'document_change_revision_changed' using errcode='40001';end if;
 if exists(select 1 from public.fiscal_documents where id=any(v_docs) and
  (document_type is distinct from 'inbound' or deleted_at is not null or status='deleted')) then
  raise exception 'invalid_inbound_document' using errcode='23514';end if;
 if exists(select 1 from public.proof_of_delivery where fiscal_document_id=any(v_docs) and
  (tenant_id is distinct from _tenant_id or (is_active and (status in('uploaded','validated') or storage_path is not null or photo_url is not null or signature_url is not null or received_at is not null)))) then
  raise exception 'replanning_has_delivery_evidence' using errcode='23514';end if;
 if exists(select 1 from public.fiscal_documents where id=any(v_docs) and (status in('delivered','returned','refused','failed','cancelled','partial_delivery','not_delivered')
  or (((nfse_emitted_at is not null) and not (_action='detach' and private.can_detach_planned_fiscal_document(_tenant_id,_load_id,id)))
    and not (_action='attach' and load_id is null and status='confirmed'
      and current_delivery_attempt_id is null and v_trip is null
      and exists(select 1 from public.loads target where target.id=_load_id
        and target.tenant_id=_tenant_id and target.status='planned' and target.trip_id is null)
      and not exists(select 1 from public.current_load_items assigned where assigned.fiscal_document_id=public.fiscal_documents.id)
      and not exists(select 1 from public.fiscal_documents issued where issued.id=public.fiscal_documents.cte_emitted_outbound_id
        and (issued.tenant_id is distinct from _tenant_id or (issued.load_id is not null and issued.load_id<>_load_id))))))) then
  raise exception 'replanning_requires_fiscal_review' using errcode='23514';end if;
 if exists(select 1 from public.current_load_items where fiscal_document_id=any(v_docs) and (load_id<>_load_id or tenant_id<>_tenant_id)) then
  raise exception 'document_already_linked' using errcode='23514';end if;

 if _action='attach' then
  if exists(select 1 from public.fiscal_documents where id=any(v_docs) and load_id is not null and load_id<>_load_id) then
   raise exception 'document_already_linked' using errcode='23514';end if;
  select coalesce(array_agg(d.id order by d.id),array[]::uuid[]) into v_effective from public.fiscal_documents d
   where d.id=any(v_docs) and not exists(select 1 from public.current_load_items i where i.fiscal_document_id=d.id);
  if exists(select 1 from public.current_dispatch_stop_documents where fiscal_document_id=any(v_effective)) then
   raise exception 'document_history_requires_reconciliation' using errcode='23514';end if;
  if exists(select 1 from public.fiscal_documents f where f.id=any(v_docs) and f.load_id is not null) then raise exception 'document_already_linked' using errcode='23514';end if;
  v_mode:=_target_stop->>'mode';
  if v_trip is not null and cardinality(v_effective)>0 then
   if v_mode='existing' then
    v_stop:=(_target_stop->>'stop_id')::uuid;
    if not exists(select 1 from public.dispatch_stops s join public.fiscal_documents f on f.client_id=s.client_id and f.tenant_id=s.tenant_id where s.id=v_stop and f.id=v_docs[1] and f.client_id is not null) then raise exception 'running_note_client_mismatch' using errcode='23514';end if;
    if not exists(select 1 from public.dispatch_stops where id=v_stop and tenant_id=_tenant_id and dispatch_trip_id=v_trip
      and status='pending' and actual_arrival_at is null and actual_departure_at is null) then
     raise exception 'invalid_replanning_target_stop' using errcode='23514';end if;
   elsif v_mode='new' then
    v_destination:=nullif(btrim(_target_stop->>'destination'),'');v_lat:=(_target_stop->>'latitude')::numeric;v_lng:=(_target_stop->>'longitude')::numeric;
    select client_id into v_client from public.fiscal_documents where id=v_docs[1] and tenant_id=_tenant_id;
    if v_destination is null or v_lat is null or v_lng is null or v_lat not between -90 and 90 or v_lng not between -180 and 180 then
     raise exception 'replanning_destination_and_coordinates_required' using errcode='22023';end if;
    if v_client is not null then
     perform id from public.clients where id=v_client and tenant_id=_tenant_id and active for share nowait;
     if not found then raise exception 'invalid_client_for_tenant' using errcode='23514';end if;
    end if;
    insert into public.dispatch_stops(tenant_id,dispatch_trip_id,stop_order,destination,client_id,status,latitude,longitude,notes)
     select _tenant_id,v_trip,coalesce(max(stop_order),0)+1,v_destination,v_client,'pending',v_lat,v_lng,_reason from public.dispatch_stops
     where dispatch_trip_id=v_trip returning id into v_stop;
   else raise exception 'explicit_document_stop_required' using errcode='23514';end if;
  elsif v_trip is null and ((_revision is not null and v_mode is distinct from 'unassigned') or (v_mode is not null and v_mode<>'unassigned')) then
   raise exception 'replanning_target_unassigned' using errcode='22023';
  end if;
  -- Existing attachments are a no-op; never relocate them through this endpoint.
  if _revision is not null and cardinality(v_effective)<>cardinality(v_docs) then
   raise exception 'document_already_linked' using errcode='23514';end if;
  insert into public.current_load_items(id,tenant_id,load_id,fiscal_document_id,delivery_attempt_id,source_delivery_item_id,item_description,quantity,pallet_count,weight_kg,volume_m3)
   select gen_random_uuid(),_tenant_id,_load_id,f.id,null,null,coalesce(nullif(f.product_summary,''),'Documento '||coalesce(f.invoice_number,f.id::text)),
    1,coalesce(f.pallet_count,0),coalesce(f.weight_kg,0),0 from public.fiscal_documents f where f.id=any(v_effective) and f.current_delivery_attempt_id is null
   union all
   select (item->>'id')::uuid,_tenant_id,_load_id,f.id,a.id,(item->>'source_item_id')::uuid,item->>'item_description',
    (item->>'quantity')::numeric,(item->>'pallet_count')::integer,(item->>'weight_kg')::numeric,(item->>'volume_m3')::numeric
   from public.fiscal_documents f join public.delivery_attempts a on a.id=f.current_delivery_attempt_id and a.tenant_id=f.tenant_id and a.fiscal_document_id=f.id
   cross join lateral jsonb_array_elements(a.items) item where f.id=any(v_effective);
  get diagnostics v_items=row_count;
  -- Product-expansion triggers can insert more than the statement row count.
  select count(*) into v_items from public.current_load_items where load_id=_load_id and tenant_id=_tenant_id and fiscal_document_id=any(v_effective);
  if v_stop is not null then insert into public.current_dispatch_stop_documents(tenant_id,dispatch_stop_id,fiscal_document_id,load_id)
   select _tenant_id,v_stop,id,_load_id from unnest(v_effective) docs(id);end if;
 else
  if exists(select 1 from public.fiscal_documents d where d.id=any(v_docs) and
    (d.load_id is distinct from _load_id or not exists(select 1 from public.current_load_items i where i.fiscal_document_id=d.id and i.load_id=_load_id))) then
   raise exception 'document_selection_changed' using errcode='23514';end if;
  delete from public.current_dispatch_stop_documents where fiscal_document_id=any(v_docs) and dispatch_stop_id=any(v_stops);
  with retired as(update public.dispatch_stops s set status='cancelled',updated_at=clock_timestamp(),
   notes=concat_ws(E'\n',nullif(s.notes,''),'Remoção de documentos: '||_reason)
   where s.id=any(v_stops) and s.status='pending' and not exists(select 1 from public.current_dispatch_stop_documents where dispatch_stop_id=s.id)
   returning id) select coalesce(array_agg(id order by id),array[]::uuid[]) into v_retired from retired;
  -- Detach a soon-empty load BEFORE mirror-trigger cleanup can remove it.
  if v_trip is not null and not exists(select 1 from public.current_load_items where load_id=_load_id
    and (fiscal_document_id is null or not(fiscal_document_id=any(v_docs)))) then
   delete from public.dispatch_trip_loads where load_id=_load_id and dispatch_trip_id=v_trip;
   if not exists(select 1 from public.dispatch_trip_loads where dispatch_trip_id=v_trip) then
    update public.dispatch_trips set status='cancelled',updated_at=clock_timestamp() where id=v_trip;v_cancelled:=array[v_trip];
   end if;
  end if;
  delete from public.current_load_items where fiscal_document_id=any(v_docs) and load_id=_load_id and tenant_id=_tenant_id;
  get diagnostics v_items=row_count;
  perform public.delete_load_if_empty(_load_id);
 end if;
 perform v.id from public.vehicles v join public.loads l on l.vehicle_id=v.id and l.tenant_id=v.tenant_id where l.id=_load_id and v.tenant_id=_tenant_id for share of v nowait;
 if not found then raise exception 'running_note_vehicle_required' using errcode='23514';end if;
 if exists(select 1 from public.loads l join public.vehicles v on v.id=l.vehicle_id and v.tenant_id=l.tenant_id where l.id=_load_id and ((coalesce(v.max_weight_kg,0)>0 and (select coalesce(sum(i.weight_kg),0) from public.current_load_items i where i.load_id=_load_id)>v.max_weight_kg) or (coalesce(v.max_pallets,0)>0 and (select coalesce(sum(i.pallet_count),0) from public.current_load_items i where i.load_id=_load_id)>v.max_pallets))) then raise exception 'target_load_capacity_exceeded' using errcode='23514';end if;
 select coalesce(array_agg(id),array[]::uuid[]) into v_remaining from public.loads where id in(select (x->>'id')::uuid from jsonb_array_elements(v_graph->'loads') x);
 if cardinality(v_remaining)>0 then perform private.assert_running_note_graph_v1(_tenant_id,v_remaining);end if;
 v_result:=jsonb_build_object('action',_action,'load_id',_load_id,'document_ids',v_docs,'document_count',cardinality(v_docs),
  'updated',case when _action='attach' then cardinality(v_docs) else 0 end,'removed',case when _action='detach' then v_items else 0 end,
  'added',case when _action='attach' then v_items else 0 end,'load_removed',not exists(select 1 from public.loads where id=_load_id),
  'target_stop_id',v_stop,'retired_stop_ids',v_retired,'cancelled_trip_ids',v_cancelled,'totals_recalculated',true);
 if v_items>0 then perform public._log_entity_audit(_tenant_id,'load',_load_id,
  case when _action='attach' then 'assign_documents' else 'remove_documents' end,v_before,
  jsonb_build_object('result',v_result,'reason',_reason),'document_composition');end if;
 return v_result;
exception when lock_not_available then raise exception 'composition_concurrent_change' using errcode='40001';
end;
$function$
;
revoke all on function private.assert_running_note_graph_v1(uuid,uuid[]),private.lock_running_note_graph_v1(uuid,uuid),private.attach_running_note_v1(uuid,uuid,uuid[],text,jsonb,text,text) from public,anon,authenticated,service_role;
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
 if exists(select 1 from public.loads where id=_load_id and tenant_id=_tenant_id and status in('in_transit','partial_delivery')) then
  perform private.assert_running_note_graph_v1(_tenant_id,array[_load_id]);
 else perform public._assert_load_replanning_graph(_tenant_id,array[_load_id]);end if;
 if (select count(*) from public.fiscal_documents where id=any(_document_ids) and tenant_id=_tenant_id)<>cardinality(_document_ids) then
  raise exception 'document_ownership_mismatch' using errcode='23514';end if;
 v_snapshot:=public._load_document_change_snapshot(_tenant_id,_load_id,_document_ids);
 return v_snapshot||jsonb_build_object('revision',encode(sha256(convert_to(v_snapshot::text,'UTF8')),'hex'));
end;
$function$
;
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
notify pgrst,'reload schema';


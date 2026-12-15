set local lock_timeout='3s';
do $guard$ begin if (select md5(prosrc) from pg_proc where oid='public.transition_load_status_v1(uuid,uuid,text,text)'::regprocedure) is distinct from '7dfb7f53638dcf52230c883ce8f0b11e' then raise exception 'load_completion_source_changed';end if;end $guard$;
CREATE OR REPLACE FUNCTION public.transition_load_status_v1(p_tenant_id uuid, p_load_id uuid, p_to_status text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_load public.loads%rowtype;
  v_allowed text[];
  v_trip_id uuid;
  v_parent_ids uuid[];
  v_current_parent_ids uuid[];
begin
  if auth.uid() is null or not coalesce(public.is_tenant_operator_or_admin(p_tenant_id), false) then
    raise exception 'not_authorized';
  end if;

  select *
  into v_load
  from public.loads load
  where load.id = p_load_id
    and load.tenant_id = p_tenant_id;

  if not found then
    raise exception 'load_not_found';
  end if;

  -- Observe the parent set first, then lock in the same order as delivery/start.
  -- Recheck after locking the load: a concurrent assignment may have committed
  -- between discovery and the locks. Never continue with an unlocked new parent.
  select coalesce(array_agg(id order by id),array[]::uuid[]) into v_parent_ids from (
    select v_load.trip_id id where v_load.trip_id is not null
    union select dispatch_trip_id from public.dispatch_trip_loads where load_id=p_load_id
  ) parents;
  perform id from public.dispatch_trips where id=any(v_parent_ids) order by id for update;
  perform id from public.dispatch_trip_loads where load_id=p_load_id order by dispatch_trip_id,id for update;
  select * into v_load from public.loads where id=p_load_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'load_not_found';end if;
  select coalesce(array_agg(id order by id),array[]::uuid[]) into v_current_parent_ids from (
    select v_load.trip_id id where v_load.trip_id is not null
    union select dispatch_trip_id from public.dispatch_trip_loads where load_id=p_load_id
  ) parents;
  if v_current_parent_ids is distinct from v_parent_ids then
    raise exception 'trip_graph_concurrent_change' using errcode='40001',hint='Atualize a carga e repita a operação.';
  end if;
  if exists(select 1 from public.dispatch_trips where id=any(v_parent_ids) and tenant_id is distinct from p_tenant_id)
    or exists(select 1 from public.dispatch_trip_loads where load_id=p_load_id and tenant_id is distinct from p_tenant_id) then
    raise exception 'trip_load_assignment_mismatch' using errcode='23514';
  end if;

  if v_load.status = p_to_status then
    if p_to_status = 'in_transit' then
      perform public._assert_load_transit_graph(p_load_id);
    end if;
    return jsonb_build_object(
      'load_id', p_load_id,
      'from_status', v_load.status,
      'to_status', p_to_status,
      'changed', false,
      'dispatch_trip_id', v_load.trip_id
    );
  end if;

  v_allowed := case v_load.status
    when 'planned' then array['assembling']
    when 'assembling' then array['ready', 'planned']
    when 'ready' then array['loading', 'assembling', 'in_transit']
    when 'loading' then array['loaded', 'ready', 'in_transit']
    when 'loaded' then array['in_transit']
    when 'in_transit' then array['delivered', 'divergent', 'partial_delivery', 'returned', 'refused']
    when 'divergent' then array['in_transit', 'delivered', 'partial_delivery', 'returned', 'refused']
    when 'partial_delivery' then array['delivered', 'returned']
    when 'returned' then array['delivered']
    when 'refused' then array['returned', 'delivered']
    when 'failed' then array['returned', 'delivered']
    else array[]::text[]
  end;

  if not coalesce(p_to_status = any(v_allowed), false) then
    raise exception 'invalid_load_status_transition: % -> %', v_load.status, p_to_status;
  end if;

  if p_to_status='delivered' and (v_load.gate_departure_at is null or v_load.arrival_at is null) then
    raise exception 'load_completion_requires_departure_and_arrival' using errcode='23514',hint='Preencha e salve Data Saída (Portaria) e Data de Chegada antes de marcar a carga como entregue.';
  end if;
  if p_to_status='delivered' and v_load.arrival_at<v_load.gate_departure_at then
    raise exception 'load_completion_invalid_date_order' using errcode='23514',hint='A chegada não pode ser anterior à saída.';
  end if;
  if p_to_status = 'in_transit' then
    select trip.id
    into v_trip_id
    from public.dispatch_trips trip
    where trip.tenant_id = p_tenant_id
      and trip.status in ('in_transit', 'in_progress')
      and trip.actual_start_at is not null
      and (v_load.trip_id is null or trip.id = v_load.trip_id)
      and exists (
          select 1
          from public.dispatch_trip_loads trip_load
          where trip_load.tenant_id = p_tenant_id
            and trip_load.load_id = p_load_id
            and trip_load.dispatch_trip_id = trip.id
      )
    order by trip.actual_start_at desc, trip.id
    limit 1
    for share of trip;

    if v_trip_id is null then
      raise exception 'trip_must_be_started_before_load'
        using errcode = '23514',
              hint = 'Inicie a viagem atribuída antes de marcar a carga em trânsito.';
    end if;
  end if;

  update public.loads
  set status = p_to_status,
      trip_id = case when p_to_status = 'in_transit' then v_trip_id else trip_id end,
      updated_at = now()
  where id = p_load_id
    and tenant_id = p_tenant_id;

  insert into public.load_status_history(
    tenant_id, load_id, field_name, old_value, new_value, reason, created_by
  ) values (
    p_tenant_id,
    p_load_id,
    'status',
    v_load.status,
    p_to_status,
    nullif(btrim(p_reason), ''),
    auth.uid()
  );

  perform public._log_entity_audit(
    p_tenant_id,
    'load',
    p_load_id,
    'status_transition',
    jsonb_build_object('status', v_load.status),
    jsonb_build_object(
      'status', p_to_status,
      'reason', nullif(btrim(p_reason), ''),
      'dispatch_trip_id', v_trip_id
    ),
    'transition_load_status_v1'
  );

  return jsonb_build_object(
    'load_id', p_load_id,
    'from_status', v_load.status,
    'to_status', p_to_status,
    'changed', true,
    'dispatch_trip_id', coalesce(v_trip_id, v_load.trip_id)
  );
end;
$function$
;
notify pgrst,'reload schema';


-- Read-only portal projection. No fiscal, dispatch, finance or access rows are changed.
do $acl$ declare item jsonb;begin for item in select value from jsonb_array_elements($expected$[{"signature":"public.get_public_shipment_status(uuid)","acl":"{postgres=X/postgres,service_role=X/postgres}"},{"signature":"public.get_client_portal_summary_v2(uuid,uuid,date,date)","acl":"{postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}"},{"signature":"public.get_client_portal_upcoming_deliveries(uuid,uuid,integer)","acl":"{postgres=X/postgres,service_role=X/postgres}"},{"signature":"public.get_client_portal_shipment_detail_v2(uuid)","acl":"{postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}"},{"signature":"public.get_client_portal_tracking(uuid,uuid)","acl":"{postgres=X/postgres,service_role=X/postgres}"},{"signature":"public.search_client_portal_shipments_v2(uuid,uuid,text,text[],date,date,text,text,boolean,boolean,integer,integer)","acl":"{postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}"}]$expected$::jsonb) loop if (select proacl::text from pg_proc where oid=(item->>'signature')::regprocedure) is distinct from item->>'acl' then raise exception 'portal_operational_acl_changed: %',item->>'signature';end if;end loop;end;$acl$;
CREATE OR REPLACE FUNCTION public.get_public_shipment_status(_fiscal_document_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_fd_status text; v_load_status text; v_stop_status text; v_trip_status text;
  v_has_pod boolean; v_has_critical_occ boolean;
  v_tenant uuid; v_client uuid; v_load uuid;
BEGIN
  SELECT fd.status, l.status, fd.tenant_id, fd.client_id, l.id
    INTO v_fd_status, v_load_status, v_tenant, v_client, v_load
  FROM public.fiscal_documents fd
  LEFT JOIN public.loads l ON l.id = fd.load_id AND l.tenant_id=fd.tenant_id AND l.operational_archived_at IS NULL
  WHERE fd.id = _fiscal_document_id AND fd.deleted_at IS NULL;
  IF NOT FOUND THEN RETURN NULL;END IF;
  SELECT dt.status INTO v_trip_status FROM public.dispatch_trips dt WHERE dt.tenant_id=v_tenant AND dt.status<>'cancelled' AND (dt.load_id=v_load OR EXISTS(SELECT 1 FROM public.dispatch_trip_loads link WHERE link.tenant_id=v_tenant AND link.dispatch_trip_id=dt.id AND link.load_id=v_load)) ORDER BY (dt.status IN ('in_transit','in_progress') AND dt.actual_start_at IS NOT NULL) DESC,dt.created_at DESC,dt.id DESC LIMIT 1;

  SELECT ds.status INTO v_stop_status
  FROM public.current_dispatch_stop_documents dsd
  JOIN public.dispatch_stops ds ON ds.id = dsd.dispatch_stop_id
  WHERE dsd.fiscal_document_id = _fiscal_document_id AND dsd.tenant_id=v_tenant AND ds.tenant_id=v_tenant
    AND v_load IS NOT NULL AND (dsd.load_id=v_load OR (dsd.load_id IS NULL AND EXISTS(SELECT 1 FROM public.dispatch_trip_loads link WHERE link.tenant_id=v_tenant AND link.dispatch_trip_id=ds.dispatch_trip_id AND link.load_id=v_load)))
  ORDER BY ds.updated_at DESC NULLS LAST LIMIT 1;

  SELECT EXISTS(SELECT 1 FROM public.available_delivery_proofs
    WHERE fiscal_document_id = _fiscal_document_id AND status IN ('uploaded','validated'))
    INTO v_has_pod;

  -- Ocorrência crítica vinculada à NF, à parada que contém a NF, ou ao cliente da NF (visível)
  SELECT EXISTS(
    SELECT 1 FROM public.operational_events oe
    WHERE oe.tenant_id = v_tenant
      AND oe.visible_to_client = true
      AND oe.public_status = 'open'
      AND oe.severity IN ('high','critical')
      AND (
        oe.fiscal_document_id = _fiscal_document_id
        OR (oe.fiscal_document_id IS NULL AND oe.client_id=v_client
          AND ((oe.dispatch_stop_id IN (SELECT dsd.dispatch_stop_id FROM public.current_dispatch_stop_documents dsd WHERE dsd.fiscal_document_id=_fiscal_document_id AND dsd.tenant_id=v_tenant) AND (oe.load_id IS NULL OR oe.load_id=v_load))
            OR (oe.dispatch_stop_id IS NULL AND oe.load_id=v_load)))
      )
  ) INTO v_has_critical_occ;

  IF v_has_critical_occ THEN RETURN 'exception'; END IF;
  IF v_fd_status = 'refused' THEN RETURN 'not_delivered'; END IF;
  IF v_fd_status = 'returned' THEN RETURN 'returned'; END IF;
  IF v_fd_status IN ('failed','not_delivered') THEN RETURN 'not_delivered'; END IF;
  IF v_fd_status = 'partial_delivery' THEN RETURN 'exception'; END IF;
  IF v_fd_status = 'cancelled' THEN RETURN 'cancelled'; END IF;
  IF v_fd_status = 'delivered' THEN
    RETURN CASE WHEN v_has_pod THEN 'pod_available' ELSE 'pod_pending' END;
  END IF;
  IF v_stop_status IN ('arrived','servicing','in_progress') THEN RETURN 'arrived_at_destination'; END IF;
  IF v_stop_status = 'departed' THEN RETURN 'out_for_delivery'; END IF;
  IF v_trip_status IN ('in_transit','in_progress') OR v_load_status = 'in_transit' OR v_fd_status = 'in_transit' THEN RETURN 'in_transit'; END IF;
  IF v_load_status IN ('loading','loaded') OR v_fd_status IN ('loading','loaded') THEN RETURN 'loaded'; END IF;
  IF v_load_status IN ('planned','assembling','ready') THEN RETURN 'being_prepared'; END IF;
  IF v_fd_status IN ('confirmed','assigned','pending') THEN RETURN 'received'; END IF;
  RETURN COALESCE(v_fd_status, 'received');
END $function$;

CREATE OR REPLACE FUNCTION public.get_client_portal_summary_v2(_tenant_id uuid, _client_id uuid DEFAULT NULL::uuid, _start_date date DEFAULT NULL::date, _end_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  _client_ids uuid[];
  _result jsonb;
BEGIN
  PERFORM public._portal_assert_client_access(_tenant_id,_client_id);
  SELECT COALESCE(array_agg(DISTINCT client_id), ARRAY[]::uuid[])
  INTO _client_ids
  FROM public.client_portal_access
  WHERE tenant_id = _tenant_id AND user_id = auth.uid() AND active = true
    AND (_client_id IS NULL OR client_id = _client_id);

  IF array_length(_client_ids, 1) IS NULL THEN
    RETURN jsonb_build_object(
      'in_transit',0,'delivered',0,'delayed',0,
      'pending_pickup',0,'scheduled_pickups',0,
      'pending_pod',0,'open_occurrences',0,
      'client_action_required',0,
      'deliveries_today',0,'deliveries_tomorrow',0,
      'documents_last_7_days',0
    );
  END IF;

  WITH fds AS (
    SELECT fd.*,public.get_public_shipment_status(fd.id) AS portal_status FROM public.fiscal_documents fd
    WHERE fd.tenant_id = _tenant_id AND fd.deleted_at IS NULL AND ((fd.client_id = ANY(_client_ids) AND NOT EXISTS(select 1 from private.portal_cnpj_enrollments where user_id=auth.uid())) OR private.portal_cnpj_document_scope(_tenant_id,fd.id,_client_id))
      AND (_start_date IS NULL OR fd.issue_date >= _start_date)
      AND (_end_date   IS NULL OR fd.issue_date <= _end_date)
  )
  SELECT jsonb_build_object(
    'in_transit', (SELECT count(*) FROM fds WHERE portal_status IN ('in_transit','out_for_delivery','arrived_at_destination')),
    'in_preparation',(SELECT count(*) FROM fds WHERE portal_status IN ('being_prepared','loaded')),
    'active_loads',(SELECT count(DISTINCT l.id) FROM fds fd JOIN public.loads l ON l.id=fd.load_id AND l.tenant_id=fd.tenant_id WHERE l.operational_archived_at IS NULL AND l.status NOT IN ('delivered','completed','cancelled') AND fd.status NOT IN ('delivered','partial_delivery','returned','refused','failed','cancelled','not_delivered')),
    'active_trips',(SELECT count(DISTINCT dt.id) FROM fds fd JOIN public.loads l ON l.id=fd.load_id AND l.tenant_id=fd.tenant_id AND l.operational_archived_at IS NULL JOIN public.dispatch_trips dt ON dt.tenant_id=fd.tenant_id AND (dt.load_id=fd.load_id OR EXISTS(SELECT 1 FROM public.dispatch_trip_loads link WHERE link.tenant_id=fd.tenant_id AND link.dispatch_trip_id=dt.id AND link.load_id=fd.load_id)) WHERE dt.status IN ('in_transit','in_progress') AND dt.actual_start_at IS NOT NULL AND fd.status NOT IN ('delivered','partial_delivery','returned','refused','failed','cancelled','not_delivered')),
    'delivered',  (SELECT count(*) FROM fds WHERE status = 'delivered'),
    'delayed', (SELECT count(*) FROM fds fd
                JOIN public.current_dispatch_stop_documents dsd ON dsd.fiscal_document_id = fd.id
                JOIN public.dispatch_stops ds ON ds.id = dsd.dispatch_stop_id
                WHERE ds.status IN ('pending','arriving','in_progress')
                  AND ds.planned_arrival_at < now()),
    'pending_pickup', (SELECT count(*) FROM public.pickup_orders po
                       WHERE po.tenant_id = _tenant_id
                         AND po.status IN ('pendente','vinculada')
                         AND po.remitter_client_id = ANY(_client_ids)),
    'scheduled_pickups', (SELECT count(*) FROM public.pickup_orders po
                          WHERE po.tenant_id = _tenant_id
                            AND po.status = 'agendada'
                            AND po.remitter_client_id = ANY(_client_ids)),
    'pending_pod', (SELECT count(*) FROM fds fd
                    WHERE fd.status = 'delivered'
                      AND NOT EXISTS (SELECT 1 FROM public.available_delivery_proofs p
                                      WHERE p.fiscal_document_id = fd.id
                                        AND p.status IN ('uploaded','validated'))),
    'open_occurrences', (SELECT count(*) FROM public.operational_events oe
                         WHERE oe.tenant_id = _tenant_id
                           AND oe.visible_to_client = true
                           AND oe.public_status = 'open'
                           AND oe.client_id = ANY(_client_ids)),
    'client_action_required', (SELECT count(*) FROM public.operational_events oe
                               WHERE oe.tenant_id = _tenant_id
                                 AND oe.visible_to_client = true
                                 AND oe.client_action_required = true
                                 AND oe.public_status <> 'resolved'
                                 AND oe.client_id = ANY(_client_ids)),
    'deliveries_today', (SELECT count(*) FROM fds fd
                         JOIN public.current_dispatch_stop_documents dsd ON dsd.fiscal_document_id = fd.id
                         JOIN public.dispatch_stops ds ON ds.id = dsd.dispatch_stop_id
                         WHERE ds.planned_arrival_at::date = CURRENT_DATE),
    'deliveries_tomorrow', (SELECT count(*) FROM fds fd
                            JOIN public.current_dispatch_stop_documents dsd ON dsd.fiscal_document_id = fd.id
                            JOIN public.dispatch_stops ds ON ds.id = dsd.dispatch_stop_id
                            WHERE ds.planned_arrival_at::date = CURRENT_DATE + 1),
    'documents_last_7_days', (SELECT count(*) FROM fds WHERE issue_date >= CURRENT_DATE - 7)
  ) INTO _result;

  RETURN _result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_client_portal_upcoming_deliveries(_tenant_id uuid, _client_id uuid DEFAULT NULL::uuid, _limit integer DEFAULT 8)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  _client_ids uuid[];
  _can_driver boolean := false;
  _can_vehicle boolean := false;
  _rows jsonb;
BEGIN
  IF _limit IS NULL OR _limit NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'portal_invalid_pagination' USING ERRCODE='22023';END IF;
  PERFORM public._portal_assert_client_access(_tenant_id,_client_id);
  SELECT COALESCE(array_agg(DISTINCT client_id), ARRAY[]::uuid[])
  INTO _client_ids
  FROM public.client_portal_access
  WHERE tenant_id = _tenant_id AND user_id = auth.uid() AND active = true
    AND (_client_id IS NULL OR client_id = _client_id);

  IF array_length(_client_ids, 1) IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT bool_or(can_view_driver_contact), bool_or(can_view_vehicle_live)
  INTO _can_driver, _can_vehicle
  FROM public.client_portal_access
  WHERE tenant_id = _tenant_id AND user_id = auth.uid() AND active = true
    AND client_id = ANY(_client_ids);

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO _rows
  FROM (
    SELECT
      fd.id AS fiscal_document_id,
      fd.invoice_number,
      fd.recipient,
      fd.recipient_city,
      fd.recipient_state,
      ds.planned_arrival_at,
      public.get_public_shipment_status(fd.id) AS public_status,
      EXISTS (SELECT 1 FROM public.operational_events oo
              WHERE oo.tenant_id=fd.tenant_id AND (oo.fiscal_document_id=fd.id OR (oo.fiscal_document_id IS NULL AND oo.client_id=fd.client_id AND oo.load_id=fd.load_id)) AND oo.visible_to_client = true
                AND oo.public_status = 'open') AS has_open_occurrence,
      EXISTS (SELECT 1 FROM public.available_delivery_proofs p
              WHERE p.fiscal_document_id = fd.id
                AND p.status IN ('uploaded','validated')) AS has_pod,
      l.load_number,
      CASE WHEN EXISTS(SELECT 1 FROM public.client_portal_access a WHERE a.tenant_id=_tenant_id AND a.user_id=auth.uid() AND a.active AND a.can_view_driver_contact AND (_client_id IS NULL OR a.client_id=_client_id) AND ((a.client_id=fd.client_id AND NOT EXISTS(SELECT 1 FROM private.portal_cnpj_enrollments WHERE user_id=auth.uid())) OR private.portal_cnpj_document_scope(_tenant_id,fd.id,a.client_id))) THEN drv.name END AS driver_name,
      CASE WHEN EXISTS(SELECT 1 FROM public.client_portal_access a WHERE a.tenant_id=_tenant_id AND a.user_id=auth.uid() AND a.active AND a.can_view_vehicle_live AND (_client_id IS NULL OR a.client_id=_client_id) AND ((a.client_id=fd.client_id AND NOT EXISTS(SELECT 1 FROM private.portal_cnpj_enrollments WHERE user_id=auth.uid())) OR private.portal_cnpj_document_scope(_tenant_id,fd.id,a.client_id))) THEN v.plate END AS vehicle_plate
    FROM public.fiscal_documents fd
    LEFT JOIN LATERAL(SELECT stop.* FROM public.current_dispatch_stop_documents link JOIN public.dispatch_stops stop ON stop.id=link.dispatch_stop_id AND stop.tenant_id=fd.tenant_id WHERE link.fiscal_document_id=fd.id AND link.tenant_id=fd.tenant_id AND link.load_id=fd.load_id ORDER BY link.created_at DESC,link.id DESC LIMIT 1) ds ON true
    LEFT JOIN public.loads l ON l.id = fd.load_id AND l.tenant_id=fd.tenant_id AND l.operational_archived_at IS NULL
    LEFT JOIN LATERAL(SELECT dt.* FROM public.dispatch_trips dt WHERE l.id IS NOT NULL AND dt.tenant_id=fd.tenant_id AND dt.status<>'cancelled' AND (dt.load_id=fd.load_id OR EXISTS(SELECT 1 FROM public.dispatch_trip_loads link WHERE link.tenant_id=fd.tenant_id AND link.dispatch_trip_id=dt.id AND link.load_id=fd.load_id)) ORDER BY (dt.id=ds.dispatch_trip_id) DESC NULLS LAST,(dt.status IN ('in_transit','in_progress')) DESC,dt.created_at DESC,dt.id DESC LIMIT 1) dt ON true
    LEFT JOIN public.drivers drv ON drv.id = dt.driver_id AND drv.tenant_id=fd.tenant_id
    LEFT JOIN public.vehicles v ON v.id = dt.vehicle_id AND v.tenant_id=fd.tenant_id
    WHERE fd.tenant_id = _tenant_id AND fd.deleted_at IS NULL
      AND ((fd.client_id = ANY(_client_ids) AND NOT EXISTS(select 1 from private.portal_cnpj_enrollments where user_id=auth.uid())) OR private.portal_cnpj_document_scope(_tenant_id,fd.id,_client_id))
      AND fd.status NOT IN ('delivered','cancelled')

    ORDER BY (public.get_public_shipment_status(fd.id) IN ('in_transit','out_for_delivery','arrived_at_destination')) DESC,ds.planned_arrival_at NULLS LAST, fd.updated_at DESC,fd.id
    LIMIT _limit
  ) t;

  RETURN _rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.search_client_portal_shipments_v2(_tenant_id uuid, _client_id uuid DEFAULT NULL::uuid, _search text DEFAULT NULL::text, _status text[] DEFAULT NULL::text[], _start_date date DEFAULT NULL::date, _end_date date DEFAULT NULL::date, _city text DEFAULT NULL::text, _state text DEFAULT NULL::text, _has_pod boolean DEFAULT NULL::boolean, _has_occurrence boolean DEFAULT NULL::boolean, _limit integer DEFAULT 50, _offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE _rows jsonb; _total int; _search_norm text;
BEGIN
  -- portal_bounded_pagination_v1
  IF _limit IS NULL OR _limit NOT BETWEEN 1 AND 200 OR _offset IS NULL OR _offset NOT BETWEEN 0 AND 1000000 THEN
    RAISE EXCEPTION 'portal_invalid_pagination' USING ERRCODE = '22023';
  END IF;
  PERFORM public._portal_assert_client_access(_tenant_id, _client_id);
  IF NOT EXISTS(SELECT 1 FROM public.client_portal_access
                WHERE tenant_id=_tenant_id AND user_id=auth.uid() AND active=true) THEN
    RETURN jsonb_build_object('rows','[]'::jsonb,'total',0);
  END IF;
  _search_norm := NULLIF(trim(_search), '');

  WITH base AS (
    SELECT fd.id AS fiscal_document_id, fd.tenant_id, fd.client_id,
      fd.invoice_number, fd.access_key, fd.issue_date, fd.document_type,
      fd.status AS document_status, fd.client_load_number, fd.reference_number,
      fd.remitter, fd.remitter_cnpj, fd.recipient, fd.recipient_cnpj,
      fd.recipient_city, fd.recipient_state, fd.recipient_neighborhood,
      fd.product_summary, fd.volume_count, fd.pallet_count, fd.weight_kg,
      CASE WHEN public.portal_user_can_view_financial(_tenant_id, fd.id) THEN fd.value END AS value,
      CASE WHEN public.portal_user_can_view_financial(_tenant_id, fd.id) THEN fd.freight_value END AS freight_value,
      fd.load_id, fd.pickup_order_id, fd.updated_at,
      l.load_number, l.status AS load_status, l.trip_id,
      ds.id AS dispatch_stop_id, ds.status AS stop_status,
      ds.planned_arrival_at, ds.actual_arrival_at, ds.actual_departure_at,
      EXISTS (SELECT 1 FROM public.available_delivery_proofs p
              WHERE p.fiscal_document_id = fd.id AND p.status IN ('uploaded','validated')) AS has_pod,
      EXISTS (
        SELECT 1 FROM public.operational_events oe
        WHERE oe.tenant_id = _tenant_id AND oe.visible_to_client = true AND oe.public_status = 'open'
          AND (oe.fiscal_document_id = fd.id
            OR oe.dispatch_stop_id IN (SELECT dsd.dispatch_stop_id FROM public.current_dispatch_stop_documents dsd WHERE dsd.fiscal_document_id = fd.id)
            OR (oe.client_id IS NOT NULL AND oe.client_id = fd.client_id
                AND (oe.fiscal_document_id IS NULL OR oe.fiscal_document_id = fd.id)))
      ) AS has_open_occurrence,
      public.get_public_shipment_status(fd.id) AS public_status
    FROM public.fiscal_documents fd
    LEFT JOIN public.loads l ON l.id = fd.load_id AND l.tenant_id = fd.tenant_id
    LEFT JOIN LATERAL(SELECT stop.* FROM public.current_dispatch_stop_documents link JOIN public.dispatch_stops stop ON stop.id=link.dispatch_stop_id AND stop.tenant_id=fd.tenant_id WHERE link.fiscal_document_id=fd.id AND link.tenant_id=fd.tenant_id AND link.load_id=fd.load_id ORDER BY link.created_at DESC,link.id DESC LIMIT 1) ds ON true
    WHERE fd.tenant_id = _tenant_id AND fd.deleted_at IS NULL
      AND public.portal_user_can_access_fiscal_document(_tenant_id, fd.id)
      AND (_client_id IS NULL OR fd.client_id = _client_id OR private.portal_cnpj_document_scope(_tenant_id,fd.id,_client_id))
      AND (_start_date IS NULL OR fd.issue_date >= _start_date)
      AND (_end_date   IS NULL OR fd.issue_date <= _end_date)
      AND (_city  IS NULL OR fd.recipient_city  ILIKE _city)
      AND (_state IS NULL OR fd.recipient_state ILIKE _state)
      AND (_status IS NULL OR public.get_public_shipment_status(fd.id)=ANY(_status) OR ('delivered'=ANY(_status) AND public.get_public_shipment_status(fd.id) IN ('pod_pending','pod_available')) OR ('loading'=ANY(_status) AND public.get_public_shipment_status(fd.id)='loaded'))
      AND ( _search_norm IS NULL
            OR fd.invoice_number ILIKE '%' || _search_norm || '%'
            OR fd.access_key ILIKE '%' || _search_norm || '%'
            OR fd.client_load_number ILIKE '%' || _search_norm || '%'
            OR fd.reference_number ILIKE '%' || _search_norm || '%'
            OR fd.recipient ILIKE '%' || _search_norm || '%'
            OR fd.recipient_cnpj ILIKE '%' || _search_norm || '%'
            OR fd.recipient_city ILIKE '%' || _search_norm || '%'
            OR COALESCE(l.load_number,'') ILIKE '%' || _search_norm || '%' )
  ),
  filtered AS (
    SELECT * FROM base
    WHERE (_has_pod IS NULL OR has_pod = _has_pod)
      AND (_has_occurrence IS NULL OR has_open_occurrence = _has_occurrence)
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(f) ORDER BY f.issue_date DESC NULLS LAST, f.updated_at DESC), '[]'::jsonb),
         (SELECT count(*) FROM filtered)
  INTO _rows, _total
  FROM (SELECT * FROM filtered ORDER BY issue_date DESC NULLS LAST, updated_at DESC
        LIMIT _limit OFFSET _offset) f;

  RETURN jsonb_build_object('rows', _rows, 'total', _total);
END; $function$;

CREATE OR REPLACE FUNCTION public.get_client_portal_shipment_detail_v2(_fiscal_document_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  _fd public.fiscal_documents;
  _tenant uuid;
  _can_financial boolean := false;
  _can_driver boolean := false;
  _can_vehicle boolean := false;
  _trip_id uuid; _stop_id uuid;
  _timeline jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso negado a este documento' USING ERRCODE='42501'; END IF;
  SELECT * INTO _fd FROM public.fiscal_documents WHERE id = _fiscal_document_id AND deleted_at IS NULL;
  IF _fd.id IS NULL THEN RAISE EXCEPTION 'Acesso negado a este documento' USING ERRCODE='42501'; END IF;
  _tenant := _fd.tenant_id;

  IF NOT public.portal_user_can_access_fiscal_document(_tenant, _fiscal_document_id) THEN
    RAISE EXCEPTION 'Acesso negado a este documento' USING ERRCODE='42501';
  END IF;

  _can_financial := public.portal_user_can_view_financial(_tenant, _fiscal_document_id);

  SELECT bool_or(can_view_driver_contact), bool_or(can_view_vehicle_live)
  INTO _can_driver, _can_vehicle
  FROM public.client_portal_access
  WHERE tenant_id = _tenant AND user_id = auth.uid() AND active = true
    AND ((client_id=_fd.client_id AND NOT EXISTS(SELECT 1 FROM private.portal_cnpj_enrollments WHERE user_id=auth.uid())) OR private.portal_cnpj_document_scope(_tenant,_fd.id,client_id));

  SELECT ds.dispatch_trip_id, ds.id INTO _trip_id, _stop_id
  FROM public.current_dispatch_stop_documents dsd
  JOIN public.dispatch_stops ds ON ds.id = dsd.dispatch_stop_id
  WHERE dsd.fiscal_document_id = _fd.id AND dsd.tenant_id = _tenant AND ds.tenant_id = _tenant
    AND _fd.load_id IS NOT NULL AND (dsd.load_id = _fd.load_id OR (dsd.load_id IS NULL AND EXISTS (
      SELECT 1 FROM public.dispatch_trip_loads dtl WHERE dtl.tenant_id = _tenant
        AND dtl.dispatch_trip_id = ds.dispatch_trip_id AND dtl.load_id = _fd.load_id)))
    AND EXISTS (SELECT 1 FROM public.dispatch_trips dt WHERE dt.id = ds.dispatch_trip_id AND dt.tenant_id = _tenant)
  ORDER BY dsd.created_at DESC, dsd.id DESC LIMIT 1;

  IF _trip_id IS NULL AND _fd.load_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.loads WHERE id=_fd.load_id AND tenant_id=_tenant AND operational_archived_at IS NULL) THEN
    SELECT dt.id INTO _trip_id FROM public.dispatch_trips dt WHERE dt.tenant_id=_tenant AND dt.status<>'cancelled' AND (dt.load_id=_fd.load_id OR EXISTS(SELECT 1 FROM public.dispatch_trip_loads link WHERE link.tenant_id=_tenant AND link.dispatch_trip_id=dt.id AND link.load_id=_fd.load_id))
    ORDER BY (dt.status IN ('in_transit','in_progress')) DESC,dt.created_at DESC,dt.id DESC LIMIT 1;
  END IF;
  -- Build unified timeline
  WITH tl AS (
    -- Import/emit
    SELECT
      ('doc-' || _fd.id::text) AS id,
      'document'::text AS type,
      'Documento emitido'::text AS title,
      ('NF ' || COALESCE(_fd.invoice_number, '—') || ' registrada no sistema') AS description,
      COALESCE(_fd.imported_at, _fd.created_at) AS occurred_at,
      'info'::text AS severity,
      'received'::text AS public_status
    WHERE _fd.id IS NOT NULL
    UNION ALL
    -- Load link
    SELECT
      ('load-' || l.id::text),
      'status',
      ('Vinculada à carga ' || l.load_number),
      NULL,
      l.updated_at,
      'info',
      'being_prepared'
    FROM public.loads l WHERE l.id = _fd.load_id AND l.tenant_id = _tenant
    UNION ALL
    -- Trip start
    SELECT
      ('trip-start-' || dt.id::text),
      'status',
      'Viagem iniciada',
      NULL,
      dt.actual_start_at,
      'info',
      'in_transit'
    FROM public.dispatch_trips dt WHERE dt.id = _trip_id AND dt.tenant_id = _tenant AND dt.actual_start_at IS NOT NULL
    UNION ALL
    -- Stop arrival
    SELECT
      ('stop-arr-' || ds.id::text),
      'status',
      'Chegou ao destino',
      COALESCE(ds.destination, ''),
      ds.actual_arrival_at,
      'info',
      'arrived_at_destination'
    FROM public.dispatch_stops ds WHERE ds.id = _stop_id AND ds.tenant_id = _tenant AND ds.actual_arrival_at IS NOT NULL
    UNION ALL
    -- Stop departure
    SELECT
      ('stop-dep-' || ds.id::text),
      'status',
      'Saída da parada',
      NULL,
      ds.actual_departure_at,
      'info',
      NULL
    FROM public.dispatch_stops ds WHERE ds.id = _stop_id AND ds.tenant_id = _tenant AND ds.actual_departure_at IS NOT NULL
    UNION ALL
    -- Private dispatch_events are not a client publication channel.
    -- Occurrences visible to client
    SELECT
      ('oc-' || oe.id::text),
      'occurrence',
      ('Ocorrência: ' || COALESCE(oe.event_type, '—')),
      COALESCE(oe.description, ''),
      oe.created_at,
      CASE WHEN oe.severity IN ('critical','high') THEN 'danger'
           WHEN oe.severity = 'medium' THEN 'warning'
           ELSE 'info' END,
      'exception'
    FROM public.operational_events oe
    WHERE oe.tenant_id = _tenant
      AND oe.visible_to_client = true
      AND (oe.fiscal_document_id = _fd.id OR (oe.fiscal_document_id IS NULL AND oe.client_id = _fd.client_id
          AND ((oe.dispatch_stop_id = _stop_id AND (oe.load_id IS NULL OR oe.load_id = _fd.load_id))
            OR (oe.dispatch_stop_id IS NULL AND oe.load_id = _fd.load_id))))
    UNION ALL
    -- POD received
    SELECT
      ('pod-rec-' || p.id::text),
      'pod',
      'Canhoto recebido',
      NULL,
      p.received_at,
      'success',
      'pod_pending'
    FROM public.available_delivery_proofs p
    WHERE p.tenant_id = _tenant AND p.fiscal_document_id = _fd.id AND p.received_at IS NOT NULL
    UNION ALL
    -- POD validated
    SELECT
      ('pod-val-' || p.id::text),
      'pod',
      'Canhoto validado',
      NULL,
      p.validated_at,
      'success',
      'pod_available'
    FROM public.available_delivery_proofs p
    WHERE p.tenant_id = _tenant AND p.fiscal_document_id = _fd.id AND p.validated_at IS NOT NULL
    UNION ALL
    -- Delivered
    SELECT
      ('deliv-' || _fd.id::text),
      'status',
      'Entrega concluída',
      NULL,
      _fd.updated_at,
      'success',
      'delivered'
    WHERE _fd.status = 'delivered'
  )
  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY occurred_at NULLS LAST), '[]'::jsonb)
  INTO _timeline
  FROM (SELECT * FROM tl WHERE occurred_at IS NOT NULL) t;

  RETURN jsonb_build_object(
    'context', jsonb_build_object('tenant_id', _tenant, 'actor_id', auth.uid(), 'document_id', _fd.id),
    'document', jsonb_build_object(
      'id', _fd.id, 'invoice_number', _fd.invoice_number, 'access_key', _fd.access_key,
      'document_type', _fd.document_type, 'issue_date', _fd.issue_date, 'status', _fd.status,
      'client_load_number', _fd.client_load_number, 'reference_number', _fd.reference_number,
      'remitter', _fd.remitter, 'remitter_cnpj', _fd.remitter_cnpj,
      'recipient', _fd.recipient, 'recipient_cnpj', _fd.recipient_cnpj,
      'recipient_city', _fd.recipient_city, 'recipient_state', _fd.recipient_state,
      'recipient_neighborhood', _fd.recipient_neighborhood,
      'product_summary', _fd.product_summary, 'pallet_count', _fd.pallet_count, 'weight_kg', _fd.weight_kg,
      'volume_count', _fd.volume_count,
      'value', CASE WHEN _can_financial THEN _fd.value END,
      'freight_value', CASE WHEN _can_financial THEN _fd.freight_value END,
      'public_status',
        CASE
          WHEN EXISTS (SELECT 1 FROM public.operational_events o WHERE o.tenant_id=_tenant AND o.visible_to_client=true
                        AND o.public_status='open' AND (o.fiscal_document_id = _fd.id OR (o.fiscal_document_id IS NULL AND o.client_id = _fd.client_id
          AND ((o.dispatch_stop_id = _stop_id AND (o.load_id IS NULL OR o.load_id = _fd.load_id))
            OR (o.dispatch_stop_id IS NULL AND o.load_id = _fd.load_id)))))
            THEN 'exception'
          WHEN _fd.status = 'delivered' AND EXISTS (SELECT 1 FROM public.available_delivery_proofs p
                        WHERE p.tenant_id = _tenant AND p.fiscal_document_id = _fd.id AND p.status IN ('uploaded','validated'))
            THEN 'pod_available'
          WHEN _fd.status = 'delivered' THEN 'pod_pending'
          ELSE public.get_public_shipment_status(_fd.id)
        END
    ),
    'load', (SELECT jsonb_build_object('id', l.id, 'load_number', l.load_number, 'status', l.status,
              'origin', l.origin, 'destination', l.destination,
              'total_pallet_count', l.total_pallet_count, 'total_weight_kg', l.total_weight_kg)
             FROM public.loads l WHERE l.id = _fd.load_id AND l.tenant_id = _tenant),
    'trip', (SELECT jsonb_build_object('id', dt.id, 'status', dt.status,
              'planned_start_at', dt.planned_start_at, 'actual_start_at', dt.actual_start_at,
              'planned_end_at', dt.planned_end_at, 'actual_end_at', dt.actual_end_at,
              'driver_name', CASE WHEN _can_driver THEN drv.name END,
              'driver_phone', CASE WHEN _can_driver THEN drv.phone END,
              'vehicle_plate', CASE WHEN _can_vehicle THEN v.plate END)
             FROM public.dispatch_trips dt
             LEFT JOIN public.drivers drv ON drv.id = dt.driver_id AND drv.tenant_id = _tenant
             LEFT JOIN public.vehicles v ON v.id = dt.vehicle_id AND v.tenant_id = _tenant
             WHERE dt.id = _trip_id AND dt.tenant_id = _tenant),
    'stop', (SELECT jsonb_build_object('id', ds.id, 'stop_order', ds.stop_order,
              'destination', ds.destination, 'status', ds.status,
              'planned_arrival_at', ds.planned_arrival_at,
              'actual_arrival_at', ds.actual_arrival_at,
              'actual_departure_at', ds.actual_departure_at)
             FROM public.dispatch_stops ds WHERE ds.id = _stop_id AND ds.tenant_id = _tenant),
    'timeline', _timeline,
    'occurrences', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', oe.id, 'event_type', oe.event_type,
              'severity', oe.severity, 'description', oe.description,
              'public_status', oe.public_status, 'resolved_at', oe.resolved_at,
              'client_action_required', oe.client_action_required,
              'client_resolution_note', oe.client_resolution_note,
              'created_at', oe.created_at) ORDER BY oe.created_at DESC)
      FROM public.operational_events oe
      WHERE oe.tenant_id = _tenant
        AND oe.visible_to_client = true
        AND (oe.fiscal_document_id = _fd.id OR (oe.fiscal_document_id IS NULL AND oe.client_id = _fd.client_id
          AND ((oe.dispatch_stop_id = _stop_id AND (oe.load_id IS NULL OR oe.load_id = _fd.load_id))
            OR (oe.dispatch_stop_id IS NULL AND oe.load_id = _fd.load_id))))
    ), '[]'::jsonb),
    'proof_history', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'version', p.version,
       'proof_type', p.proof_type, 'status', p.status, 'receiver_name', p.receiver_name, 'received_at', p.received_at,
       'has_file', nullif(btrim(p.storage_path),'') IS NOT NULL, 'retired_at', p.retired_at) ORDER BY p.version DESC, p.id)
       FROM public.proof_of_delivery p WHERE p.tenant_id=_tenant AND p.fiscal_document_id=_fd.id AND NOT p.is_active),'[]'::jsonb),
    'proofs', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'version', p.version, 'proof_type', p.proof_type,
                'status', p.status, 'receiver_name', p.receiver_name, 'receiver_role', p.receiver_role,
                'receiver_document', CASE WHEN _can_financial THEN p.receiver_document END,
                'received_at', p.received_at, 'validated_at', p.validated_at,
                'has_file', (nullif(btrim(p.storage_path),'') IS NOT NULL)) ORDER BY p.created_at DESC)
                FROM public.current_delivery_proofs p WHERE p.tenant_id = _tenant AND p.fiscal_document_id = _fd.id), '[]'::jsonb),
    'permissions', jsonb_build_object(
      'can_view_financial', _can_financial,
      'can_download_documents', public.portal_user_can_download_fiscal_document(_tenant, _fd.id),
      'can_view_driver_contact', _can_driver,
      'can_view_vehicle_live', _can_vehicle
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_client_portal_tracking(_tenant_id uuid, _client_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  PERFORM public._portal_assert_client_access(_tenant_id, _client_id);

  WITH allowed AS (
    SELECT client_id,
           bool_or(can_view_vehicle_live)   AS can_vehicle,
           bool_or(can_view_driver_contact) AS can_driver
    FROM public.client_portal_access
    WHERE tenant_id = _tenant_id AND user_id = auth.uid() AND active = true
      AND (_client_id IS NULL OR client_id = _client_id)
    GROUP BY client_id
  ),
  base AS (
    SELECT DISTINCT
      l.id AS load_id, l.load_number, l.status, l.updated_at,
      a.client_id, a.can_vehicle, a.can_driver
    FROM public.fiscal_documents fd
    JOIN allowed a ON ((a.client_id=fd.client_id AND NOT EXISTS(SELECT 1 FROM private.portal_cnpj_enrollments WHERE user_id=auth.uid())) OR private.portal_cnpj_document_scope(_tenant_id,fd.id,a.client_id))
    JOIN public.loads l ON l.id = fd.load_id AND l.tenant_id=fd.tenant_id AND l.operational_archived_at IS NULL
    WHERE fd.tenant_id = _tenant_id AND fd.deleted_at IS NULL AND fd.status NOT IN ('delivered','partial_delivery','returned','refused','failed','cancelled','not_delivered') AND public.portal_user_can_access_fiscal_document(_tenant_id,fd.id)
      AND l.status IN ('planned','assembling','ready','loaded','in_transit','in_progress','arrived','loading','out_for_delivery')
  ),
  enriched AS (
    SELECT
      b.*,
      dt.id AS trip_id, dt.status AS trip_status,dt.vehicle_id, dt.driver_id,
      dt.actual_start_at, dt.planned_end_at,
      v.plate, v.nickname AS vehicle_nickname,
      d.name AS driver_name, d.phone AS driver_phone,
      pl.lat, pl.lng, pl.speed, pl.captured_at,
      (SELECT jsonb_build_object(
          'id', ds.id, 'sequence', ds.stop_order,
          'destination', ds.destination,
          'city', NULL::text, 'state', NULL::text,
          'planned_arrival_at', ds.planned_arrival_at)
        FROM public.dispatch_stops ds
        WHERE ds.dispatch_trip_id = dt.id AND ds.tenant_id=_tenant_id AND ds.actual_departure_at IS NULL AND NOT(ds.status=ANY(public.stop_terminal_statuses()))
          AND EXISTS(SELECT 1 FROM public.current_dispatch_stop_documents allocation JOIN public.fiscal_documents visible ON visible.id=allocation.fiscal_document_id AND visible.tenant_id=_tenant_id WHERE allocation.dispatch_stop_id=ds.id AND allocation.tenant_id=_tenant_id AND visible.load_id=b.load_id AND visible.deleted_at IS NULL AND public.portal_user_can_access_fiscal_document(_tenant_id,visible.id) AND ((b.client_id=visible.client_id AND NOT EXISTS(SELECT 1 FROM private.portal_cnpj_enrollments WHERE user_id=auth.uid())) OR private.portal_cnpj_document_scope(_tenant_id,visible.id,b.client_id)))
        ORDER BY ds.stop_order ASC LIMIT 1) AS next_stop,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'fiscal_document_id', fd2.id,
          'invoice_number', fd2.invoice_number,
          'recipient', fd2.recipient,
          'recipient_city', fd2.recipient_city,
          'recipient_state', fd2.recipient_state,
          'public_status', public.get_public_shipment_status(fd2.id),
          'planned_arrival_at', (
             SELECT ds3.planned_arrival_at FROM public.current_dispatch_stop_documents dsd3
             JOIN public.dispatch_stops ds3 ON ds3.id = dsd3.dispatch_stop_id
             WHERE dsd3.fiscal_document_id = fd2.id LIMIT 1),
          'has_pod', EXISTS(SELECT 1 FROM public.available_delivery_proofs p WHERE p.fiscal_document_id=fd2.id AND p.status IN ('uploaded','validated')),
          'has_open_occurrence', EXISTS(SELECT 1 FROM public.operational_events oe
             WHERE oe.tenant_id=_tenant_id AND oe.visible_to_client=true
               AND oe.public_status='open' AND oe.fiscal_document_id=fd2.id)
        ) ORDER BY fd2.invoice_number), '[]'::jsonb)
       FROM public.fiscal_documents fd2
       WHERE fd2.tenant_id=_tenant_id AND fd2.load_id=b.load_id
         AND fd2.deleted_at IS NULL AND public.portal_user_can_access_fiscal_document(_tenant_id,fd2.id) AND ((b.client_id=fd2.client_id AND NOT EXISTS(SELECT 1 FROM private.portal_cnpj_enrollments WHERE user_id=auth.uid())) OR private.portal_cnpj_document_scope(_tenant_id,fd2.id,b.client_id))) AS documents
    FROM base b
    LEFT JOIN LATERAL(SELECT dt.* FROM public.dispatch_trips dt WHERE dt.tenant_id=_tenant_id AND dt.status<>'cancelled' AND (dt.load_id=b.load_id OR EXISTS(SELECT 1 FROM public.dispatch_trip_loads link WHERE link.tenant_id=_tenant_id AND link.dispatch_trip_id=dt.id AND link.load_id=b.load_id)) ORDER BY (dt.status IN ('in_transit','in_progress')) DESC,dt.created_at DESC,dt.id DESC LIMIT 1) dt ON true
    LEFT JOIN public.vehicles v ON v.id = dt.vehicle_id AND v.tenant_id=_tenant_id
    LEFT JOIN public.drivers d ON d.id = dt.driver_id AND d.tenant_id=_tenant_id
    LEFT JOIN public.positions_last pl ON pl.tenant_id = _tenant_id AND pl.vehicle_id = dt.vehicle_id
  )
  SELECT jsonb_build_object(
    'items', COALESCE(jsonb_agg(
      jsonb_build_object(
        'load_id', load_id, 'load_number', load_number, 'status', CASE WHEN trip_status IN ('in_transit','in_progress') AND actual_start_at IS NOT NULL THEN 'in_transit' ELSE status END,
        'updated_at', updated_at, 'client_id', client_id, 'trip_id', trip_id,
        'plate', CASE WHEN can_vehicle THEN plate END,
        'vehicle_nickname', CASE WHEN can_vehicle THEN vehicle_nickname END,
        'lat', CASE WHEN can_vehicle AND lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180 THEN lat END,
        'lng', CASE WHEN can_vehicle AND lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180 THEN lng END,
        'speed', CASE WHEN can_vehicle THEN speed END,
        'captured_at', CASE WHEN can_vehicle THEN captured_at END,
        'driver_name',  CASE WHEN can_driver THEN driver_name END,
        'driver_phone', CASE WHEN can_driver THEN driver_phone END,
        'actual_start_at', actual_start_at, 'planned_end_at', planned_end_at,
        'next_stop', next_stop,
        'documents', documents,
        'can_view_vehicle_live', can_vehicle,
        'can_view_driver_contact', can_driver
      ) ORDER BY updated_at DESC
    ), '[]'::jsonb)
  ) INTO v_result FROM enriched;
  RETURN v_result;
END; $function$;
do $acl$ declare item jsonb;begin for item in select value from jsonb_array_elements($expected$[{"signature":"public.get_public_shipment_status(uuid)","acl":"{postgres=X/postgres,service_role=X/postgres}"},{"signature":"public.get_client_portal_summary_v2(uuid,uuid,date,date)","acl":"{postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}"},{"signature":"public.get_client_portal_upcoming_deliveries(uuid,uuid,integer)","acl":"{postgres=X/postgres,service_role=X/postgres}"},{"signature":"public.get_client_portal_shipment_detail_v2(uuid)","acl":"{postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}"},{"signature":"public.get_client_portal_tracking(uuid,uuid)","acl":"{postgres=X/postgres,service_role=X/postgres}"},{"signature":"public.search_client_portal_shipments_v2(uuid,uuid,text,text[],date,date,text,text,boolean,boolean,integer,integer)","acl":"{postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}"}]$expected$::jsonb) loop if (select proacl::text from pg_proc where oid=(item->>'signature')::regprocedure) is distinct from item->>'acl' then raise exception 'portal_operational_acl_changed: %',item->>'signature';end if;end loop;end;$acl$;

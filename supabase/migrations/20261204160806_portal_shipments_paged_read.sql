-- Read-only, same authorization rules; bulk access and late enrichment.
do $acl$ begin if(select proacl::text from pg_proc where oid='public.search_client_portal_shipments_v2(uuid,uuid,text,text[],date,date,text,text,boolean,boolean,integer,integer)'::regprocedure) is distinct from '{postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}' then raise exception 'portal_shipments_acl_changed';end if;end;$acl$;
CREATE OR REPLACE FUNCTION public.search_client_portal_shipments_v2(_tenant_id uuid, _client_id uuid DEFAULT NULL::uuid, _search text DEFAULT NULL::text, _status text[] DEFAULT NULL::text[], _start_date date DEFAULT NULL::date, _end_date date DEFAULT NULL::date, _city text DEFAULT NULL::text, _state text DEFAULT NULL::text, _has_pod boolean DEFAULT NULL::boolean, _has_occurrence boolean DEFAULT NULL::boolean, _limit integer DEFAULT 50, _offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE _rows jsonb; _total int; _search_norm text; _actor uuid:=auth.uid(); _enrolled boolean;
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
  SELECT EXISTS(SELECT 1 FROM private.portal_cnpj_enrollments WHERE user_id=_actor) INTO _enrolled;

  WITH access_grants AS MATERIALIZED(
    SELECT a.client_id,a.access_type,c.tax_id,e.cnpj,
      (e.activated_at IS NOT NULL AND c.tenant_id=e.tenant_id AND c.active AND regexp_replace(coalesce(c.tax_id,''),'[^0-9]','','g')=e.cnpj) AS enrolled_ok
    FROM public.client_portal_access a
    LEFT JOIN public.clients c ON c.id=a.client_id
    LEFT JOIN private.portal_cnpj_enrollments e ON e.user_id=a.user_id AND e.tenant_id=a.tenant_id AND e.client_id=a.client_id
    WHERE a.tenant_id=_tenant_id AND a.user_id=_actor AND a.active
  ),eligible AS MATERIALIZED(
    SELECT fd.id,fd.issue_date,fd.updated_at
    FROM public.fiscal_documents fd LEFT JOIN public.loads l ON l.id=fd.load_id AND l.tenant_id=fd.tenant_id
    WHERE fd.tenant_id=_tenant_id AND fd.deleted_at IS NULL
      AND EXISTS(SELECT 1 FROM access_grants g WHERE CASE WHEN _enrolled THEN g.enrolled_ok AND (g.client_id=fd.client_id OR (g.access_type IN ('remitter','full','financial','documents_only') AND g.cnpj=regexp_replace(coalesce(fd.remitter_cnpj,''),'[^0-9]','','g')) OR (g.access_type IN ('recipient','full','financial','documents_only') AND g.cnpj=regexp_replace(coalesce(fd.recipient_cnpj,''),'[^0-9]','','g'))) ELSE (g.client_id=fd.client_id OR(g.access_type IN ('remitter','full','financial','documents_only') AND g.tax_id IS NOT NULL AND g.tax_id=fd.remitter_cnpj) OR(g.access_type IN ('recipient','full','financial','documents_only') AND g.tax_id IS NOT NULL AND g.tax_id=fd.recipient_cnpj)) END)
      AND(_client_id IS NULL OR fd.client_id=_client_id OR(_enrolled AND EXISTS(SELECT 1 FROM access_grants g WHERE g.client_id=_client_id AND g.enrolled_ok AND (g.client_id=fd.client_id OR (g.access_type IN ('remitter','full','financial','documents_only') AND g.cnpj=regexp_replace(coalesce(fd.remitter_cnpj,''),'[^0-9]','','g')) OR (g.access_type IN ('recipient','full','financial','documents_only') AND g.cnpj=regexp_replace(coalesce(fd.recipient_cnpj,''),'[^0-9]','','g'))))))
      AND (_start_date IS NULL OR fd.issue_date >= _start_date)
      AND (_end_date   IS NULL OR fd.issue_date <= _end_date)
      AND (_city  IS NULL OR fd.recipient_city  ILIKE _city)
      AND (_state IS NULL OR fd.recipient_state ILIKE _state)
      AND ( _search_norm IS NULL
            OR fd.invoice_number ILIKE '%' || _search_norm || '%'
            OR fd.access_key ILIKE '%' || _search_norm || '%'
            OR fd.client_load_number ILIKE '%' || _search_norm || '%'
            OR fd.reference_number ILIKE '%' || _search_norm || '%'
            OR fd.recipient ILIKE '%' || _search_norm || '%'
            OR fd.recipient_cnpj ILIKE '%' || _search_norm || '%'
            OR fd.recipient_city ILIKE '%' || _search_norm || '%'
            OR COALESCE(l.load_number,'') ILIKE '%' || _search_norm || '%' )
  ),evaluated AS MATERIALIZED(
    SELECT e.*,CASE WHEN _status IS NOT NULL THEN public.get_public_shipment_status(e.id) END AS filter_status,
      CASE WHEN _has_pod IS NOT NULL THEN EXISTS(SELECT 1 FROM public.available_delivery_proofs p WHERE p.fiscal_document_id=fd.id AND p.status IN('uploaded','validated')) END AS filter_pod,
      CASE WHEN _has_occurrence IS NOT NULL THEN EXISTS(SELECT 1 FROM public.operational_events oe WHERE oe.tenant_id=_tenant_id AND oe.visible_to_client=true AND oe.public_status='open' AND(oe.fiscal_document_id=fd.id OR oe.dispatch_stop_id IN(SELECT dsd.dispatch_stop_id FROM public.current_dispatch_stop_documents dsd WHERE dsd.fiscal_document_id=fd.id) OR(oe.client_id IS NOT NULL AND oe.client_id=fd.client_id AND(oe.fiscal_document_id IS NULL OR oe.fiscal_document_id=fd.id)))) END AS filter_occurrence
    FROM eligible e JOIN public.fiscal_documents fd ON fd.id=e.id AND fd.tenant_id=_tenant_id
  ),filtered AS MATERIALIZED(
    SELECT * FROM evaluated WHERE(_status IS NULL OR filter_status=ANY(_status) OR('delivered'=ANY(_status) AND filter_status IN('pod_pending','pod_available')) OR('loading'=ANY(_status) AND filter_status='loaded'))
      AND(_has_pod IS NULL OR filter_pod=_has_pod) AND(_has_occurrence IS NULL OR filter_occurrence=_has_occurrence)
  ),page_ids AS MATERIALIZED(
    SELECT * FROM filtered ORDER BY issue_date DESC NULLS LAST,updated_at DESC,id DESC LIMIT _limit OFFSET _offset
  ),page_rights AS MATERIALIZED(
    SELECT page_ids.*,public.portal_user_can_view_financial(_tenant_id,id) AS can_financial FROM page_ids
  ),rich AS(
    SELECT fd.id AS fiscal_document_id, fd.tenant_id, fd.client_id,
      fd.invoice_number, fd.access_key, fd.issue_date, fd.document_type,
      fd.status AS document_status, fd.client_load_number, fd.reference_number,
      fd.remitter, fd.remitter_cnpj, fd.recipient, fd.recipient_cnpj,
      fd.recipient_city, fd.recipient_state, fd.recipient_neighborhood,
      fd.product_summary, fd.volume_count, fd.pallet_count, fd.weight_kg,
      CASE WHEN page.can_financial THEN fd.value END AS value,
      CASE WHEN page.can_financial THEN fd.freight_value END AS freight_value,
      fd.load_id, fd.pickup_order_id, fd.updated_at,
      l.load_number, l.status AS load_status, l.trip_id,
      ds.id AS dispatch_stop_id, ds.status AS stop_status,
      ds.planned_arrival_at, ds.actual_arrival_at, ds.actual_departure_at,
      COALESCE(page.filter_pod,EXISTS(SELECT 1 FROM public.available_delivery_proofs p WHERE p.fiscal_document_id=fd.id AND p.status IN('uploaded','validated'))) AS has_pod,
      COALESCE(page.filter_occurrence,EXISTS(SELECT 1 FROM public.operational_events oe WHERE oe.tenant_id=_tenant_id AND oe.visible_to_client=true AND oe.public_status='open' AND(oe.fiscal_document_id=fd.id OR oe.dispatch_stop_id IN(SELECT dsd.dispatch_stop_id FROM public.current_dispatch_stop_documents dsd WHERE dsd.fiscal_document_id=fd.id) OR(oe.client_id IS NOT NULL AND oe.client_id=fd.client_id AND(oe.fiscal_document_id IS NULL OR oe.fiscal_document_id=fd.id))))) AS has_open_occurrence,
      COALESCE(page.filter_status,public.get_public_shipment_status(fd.id)) AS public_status

    FROM page_rights page JOIN public.fiscal_documents fd ON fd.id=page.id AND fd.tenant_id=_tenant_id
    LEFT JOIN public.loads l ON l.id = fd.load_id AND l.tenant_id = fd.tenant_id
    LEFT JOIN LATERAL(SELECT stop.* FROM public.current_dispatch_stop_documents link JOIN public.dispatch_stops stop ON stop.id=link.dispatch_stop_id AND stop.tenant_id=fd.tenant_id WHERE link.fiscal_document_id=fd.id AND link.tenant_id=fd.tenant_id AND link.load_id=fd.load_id ORDER BY link.created_at DESC,link.id DESC LIMIT 1) ds ON true

  )
  SELECT COALESCE(jsonb_agg(to_jsonb(f) ORDER BY f.issue_date DESC NULLS LAST,f.updated_at DESC,f.fiscal_document_id DESC),'[]'::jsonb),
    (SELECT count(*) FROM filtered) INTO _rows,_total FROM rich f;
  RETURN jsonb_build_object('rows', _rows, 'total', _total);
END; $function$
;
do $acl$ begin if(select proacl::text from pg_proc where oid='public.search_client_portal_shipments_v2(uuid,uuid,text,text[],date,date,text,text,boolean,boolean,integer,integer)'::regprocedure) is distinct from '{postgres=X/postgres,service_role=X/postgres,authenticated=X/postgres}' then raise exception 'portal_shipments_acl_changed';end if;end;$acl$;

-- Read the recorded outcome of this load/attempt; never synthesize or rewrite delivery dates.
CREATE OR REPLACE FUNCTION public.get_load_operational_documents(_tenant_id uuid, _load_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_rows jsonb;v_document public.fiscal_documents%rowtype;v_id uuid;v_allocation uuid;v_historical boolean;v_outcome jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_tenant_operator_or_admin(_tenant_id),false) then raise exception 'not_authorized' using errcode='42501';end if;
 if not exists(select 1 from public.loads where id=_load_id and tenant_id=_tenant_id) then raise exception 'load_not_found' using errcode='42501';end if;
 v_rows:='[]'::jsonb;
 for v_id in select id from public.fiscal_documents where load_id=_load_id and tenant_id=_tenant_id
  union select fiscal_document_id from public.dispatch_stop_documents where load_id=_load_id and tenant_id=_tenant_id loop
  select * into strict v_document from public.fiscal_documents where id=v_id and tenant_id=_tenant_id;
  v_historical:=v_document.load_id is distinct from _load_id;
  v_allocation:=null;
  if v_historical then
   select id into strict v_allocation from public.dispatch_stop_documents where fiscal_document_id=v_id and load_id=_load_id and tenant_id=_tenant_id;
   v_document:=public._delivery_allocation_document(v_allocation);
  end if;
  v_outcome:=null;
  select jsonb_build_object('id',h.id,'outcome',h.outcome,'occurred_at',h.occurred_at,
   'recorded_at',h.recorded_at,'source',h.source,
   'delivery_date',h.document_snapshot#>>'{delivery_meta,delivery_date}',
   'delivery_date_precision',h.document_snapshot#>>'{delivery_meta,delivery_date_precision}')
  into v_outcome from public.current_delivery_document_outcomes h
  where h.tenant_id=_tenant_id and h.fiscal_document_id=v_id and h.load_id=_load_id
   and h.delivery_attempt_id is not distinct from v_document.current_delivery_attempt_id
   and (not v_historical or h.dispatch_stop_document_id=v_allocation)
  order by h.recorded_at desc,h.id desc limit 1;
  v_rows:=v_rows||jsonb_build_array((select jsonb_object_agg(key,value) from jsonb_each(to_jsonb(v_document)) where key=any(array[
   'id','invoice_number','reference_number','document_type','status','remitter','remitter_cnpj','recipient','recipient_cnpj','recipient_city','recipient_state',
   'recipient_neighborhood','pallet_count','weight_kg','value','issue_date','freight_value','freight_value_original','freight_breakdown','freight_overridden',
   'freight_override_reason','freight_confirmed_at','delivery_meta','client_load_source','load_id','deleted_at','current_delivery_attempt_id']))
   ||jsonb_build_object('operational_outcome',v_outcome,'is_historical',v_historical,'allocation_id',v_allocation,'operational_metadata',case when v_historical or v_document.document_type<>'inbound' then null
    else public._delivery_document_metadata_context(_tenant_id,_load_id,v_id) end));
 end loop;
 return jsonb_build_object('actor_id',auth.uid(),'tenant_id',_tenant_id,'load_id',_load_id,'documents',v_rows);
end;
$function$
;


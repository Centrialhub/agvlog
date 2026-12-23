CREATE OR REPLACE FUNCTION public.replace_delivery_receipt_v1(_tenant_id uuid, _receipt_id uuid, _request_id uuid, _path text, _reason text, _expected_updated_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_old public.delivery_receipts%rowtype;v_new public.delivery_receipts%rowtype;v_existing public.delivery_receipt_replacements%rowtype;
  v_hash text;v_response jsonb;v_mime text;
begin
  if auth.uid() is null or not coalesce(public.is_tenant_operator_or_admin(_tenant_id),false) then
    raise exception 'delivery_receipt_replacement_not_authorized' using errcode='42501';end if;
  if _request_id is null or length(coalesce(btrim(_reason),'')) not between 5 and 1000
    or _path is null or _path not like _tenant_id::text||'/delivery-replacements/%'
    or _path like '%..%' or _path like '%\%' then
    raise exception 'invalid_delivery_receipt_replacement' using errcode='22023';end if;
  v_hash:=encode(sha256(convert_to(concat_ws('|',_tenant_id,_receipt_id,_path,btrim(_reason)),'UTF8')),'hex');
  select * into v_existing from public.delivery_receipt_replacements where request_id=_request_id for update;
  if found then
    if v_existing.tenant_id<>_tenant_id or v_existing.actor_id<>auth.uid() or v_existing.payload_hash<>v_hash then
      raise exception 'delivery_receipt_replacement_request_conflict' using errcode='23514';end if;
    return v_existing.response;
  end if;
  select lower(coalesce(metadata->>'mimetype','')) into v_mime from storage.objects where bucket_id='receipts' and name=_path for share;
  if not found or v_mime not in('application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif') then
    raise exception 'delivery_receipt_replacement_file_invalid' using errcode='23514';end if;
  if exists(select 1 from public.delivery_receipts where tenant_id=_tenant_id and _path in(original_path,processed_path,pdf_path)) then
    raise exception 'delivery_receipt_replacement_file_used' using errcode='23514';end if;
  select * into v_old from public.delivery_receipts where id=_receipt_id and tenant_id=_tenant_id and is_active for update;
  if not found then raise exception 'delivery_receipt_not_found' using errcode='P0002';end if;
  if _expected_updated_at is null or v_old.updated_at is distinct from _expected_updated_at then
    raise exception 'delivery_receipt_changed' using errcode='40001';end if;
  update public.delivery_receipts set is_active=false,digital_status='superseded',updated_at=clock_timestamp() where id=v_old.id;
  insert into public.delivery_receipts(tenant_id,delivery_event_id,dispatch_trip_id,dispatch_stop_id,driver_id,vehicle_id,
    previous_receipt_id,version,is_active,digital_status,physical_status,storage_bucket,original_path,processed_path,pdf_path,
    signature_path,scan_mode,scan_quality,receiver_name,receiver_document,receiver_role,captured_at,delivered_at,latitude,
    longitude,accuracy_m,email_status,created_by)
  values(v_old.tenant_id,v_old.delivery_event_id,v_old.dispatch_trip_id,v_old.dispatch_stop_id,v_old.driver_id,v_old.vehicle_id,
    v_old.id,v_old.version+1,true,'pending_validation',v_old.physical_status,'receipts',
    case when v_mime<>'application/pdf' then _path else null end,
    case when v_mime<>'application/pdf' then _path else null end,
    case when v_mime='application/pdf' then _path else null end,
    v_old.signature_path,'operator_replacement',jsonb_build_object('replacement_reason',btrim(_reason)),v_old.receiver_name,
    v_old.receiver_document,v_old.receiver_role,clock_timestamp(),v_old.delivered_at,v_old.latitude,v_old.longitude,
    v_old.accuracy_m,'not_sent',auth.uid()) returning * into v_new;
  insert into public.delivery_receipt_documents(receipt_id,document_reference_id,tenant_id,document_snapshot)
    select v_new.id,document_reference_id,tenant_id,document_snapshot from public.delivery_receipt_documents where receipt_id=v_old.id;
  v_response:=jsonb_build_object('version',1,'tenant_id',_tenant_id,'actor_id',auth.uid(),'request_id',_request_id,
    'previous_receipt_id',v_old.id,'replacement_receipt_id',v_new.id,'digital_status',v_new.digital_status,
    'updated_at',v_new.updated_at,'confirmed',true);
  insert into public.delivery_receipt_replacements(request_id,tenant_id,actor_id,previous_receipt_id,replacement_receipt_id,payload_hash,response)
    values(_request_id,_tenant_id,auth.uid(),v_old.id,v_new.id,v_hash,v_response);
  perform public._log_entity_audit(_tenant_id,'delivery_receipt',v_old.id,'superseded',to_jsonb(v_old),
    jsonb_build_object('replacement_receipt_id',v_new.id,'reason',btrim(_reason)),'replace_delivery_receipt_v1');
  perform public._log_entity_audit(_tenant_id,'delivery_receipt',v_new.id,'replacement_created',null,to_jsonb(v_new),'replace_delivery_receipt_v1');
  return v_response;
end;$function$


CREATE OR REPLACE FUNCTION storage_evidence_private.is_retained(_bucket text, _path text, _tenant_id uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if _bucket='receipts' then
    return
      exists(select 1 from public.driver_delivery_fiscal_conflicts conflict
        where (_tenant_id is null or conflict.tenant_id=_tenant_id) and (
          conflict.delivery_payload->>'receipt_original_path'=_path
          or conflict.delivery_payload->>'receipt_processed_path'=_path
          or conflict.delivery_payload->>'receipt_thumbnail_path'=_path
          or conflict.delivery_payload->>'signature_path'=_path
          or storage_evidence_private.array_contains_path(
            conflict.delivery_payload->'photo_paths',_path)))
      or exists(select 1 from public.proof_of_delivery proof
        where (_tenant_id is null or proof.tenant_id=_tenant_id)
          and coalesce(nullif(proof.storage_bucket,''),'receipts')='receipts'
          and (proof.storage_path=_path or proof.photo_url=_path or proof.signature_url=_path
            or proof.metadata->>'signature_path'=_path
            or storage_evidence_private.array_contains_path(proof.metadata->'photo_paths',_path)))
      or exists(select 1 from public.dispatch_events event
        where (_tenant_id is null or event.tenant_id=_tenant_id) and (
          event.payload->>'signature_path'=_path
          or storage_evidence_private.array_contains_path(event.payload->'photo_paths',_path)
          or event.payload#>>'{details,signature_path}'=_path
          or storage_evidence_private.array_contains_path(event.payload#>'{details,photo_paths}',_path)
          or event.payload#>>'{delivery_request,details,signature_path}'=_path
          or storage_evidence_private.array_contains_path(
            event.payload#>'{delivery_request,details,photo_paths}',_path)))
      or exists(select 1 from public.operational_events event
        where (_tenant_id is null or event.tenant_id=_tenant_id) and (
          event.report_details->>'signature_path'=_path
          or storage_evidence_private.array_contains_path(event.report_details->'photo_paths',_path)
          or event.payload->>'signature_path'=_path
          or storage_evidence_private.array_contains_path(event.payload->'photo_paths',_path)))
      or exists(select 1 from public.driver_expenses expense
        where (_tenant_id is null or expense.tenant_id=_tenant_id) and expense.receipt_url=_path)
      or exists(select 1 from public.driver_settlement_payments payment
        where (_tenant_id is null or payment.tenant_id=_tenant_id) and payment.receipt_url=_path)
      or exists(select 1 from public.payables payable
        where (_tenant_id is null or payable.tenant_id=_tenant_id) and payable.receipt_url=_path);
  elsif _bucket='occurrence-return-proofs' then
    return exists(select 1 from public.occurrence_return_sheets sheet
      where (_tenant_id is null or sheet.tenant_id=_tenant_id) and sheet.signed_proof_url=_path);
  elsif _bucket='pallet-return-proofs' then
    return exists(select 1 from public.pallet_return_protocols protocol
      where (_tenant_id is null or protocol.tenant_id=_tenant_id) and protocol.signed_proof_url=_path);
  end if;
  return false;
end;$function$

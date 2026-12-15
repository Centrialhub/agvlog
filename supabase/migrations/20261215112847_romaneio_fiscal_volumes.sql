create or replace function public.get_load_romaneio_items_v1(_tenant_id uuid,_load_ids uuid[])
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or private.request_tenant_id() is distinct from _tenant_id
   or not public.is_tenant_operator_or_admin(_tenant_id) then
  raise exception 'romaneio_not_authorized' using errcode='42501';
 end if;
 if coalesce(cardinality(_load_ids),0) not between 1 and 100 or array_position(_load_ids,null) is not null then
  raise exception 'invalid_romaneio_loads' using errcode='22023';
 end if;
 with grouped as (
  select (array_agg(i.id order by i.id))[1] id,i.load_id,i.fiscal_document_id,
   sum(i.weight_kg) weight_kg,sum(coalesce(i.pallet_count,0)) pallet_count
  from public.load_items i where i.tenant_id=_tenant_id and i.load_id=any(_load_ids)
  group by i.load_id,i.fiscal_document_id,case when i.fiscal_document_id is null then i.id else null end
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'load_id',g.load_id,'fiscal_document_id',g.fiscal_document_id,
  'weight_kg',g.weight_kg,'pallet_count',g.pallet_count,'fiscal_documents',
  case when f.id is null then null else jsonb_build_object('invoice_number',f.invoice_number,'remitter',f.remitter,
   'recipient',f.recipient,'recipient_city',f.recipient_city,'recipient_state',f.recipient_state,
   'recipient_neighborhood',f.recipient_neighborhood,'value',f.value,'weight_kg',f.weight_kg,'issue_date',f.issue_date,'volume_count',f.volume_count) end)
  order by g.load_id,g.id),'[]'::jsonb) into result
 from grouped g left join public.fiscal_documents f on f.id=g.fiscal_document_id and f.tenant_id=_tenant_id;
 if exists(select 1 from jsonb_array_elements(result) r where r->>'fiscal_document_id' is not null and r->'fiscal_documents'='null'::jsonb) then
  raise exception 'romaneio_document_unavailable' using errcode='42501';
 end if;
 return result;
end $$;
revoke all on function public.get_load_romaneio_items_v1(uuid,uuid[]) from public,anon,service_role;
grant execute on function public.get_load_romaneio_items_v1(uuid,uuid[]) to authenticated;

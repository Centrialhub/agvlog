-- Separate driver correction scope; existing operator APIs retain their ACLs.
create function private.driver_delivery_correction_allowed(_tenant uuid,_load uuid,_document uuid,_stop uuid)
returns boolean language sql stable security invoker set search_path='' as $fn$
 select auth.uid() is not null and exists(
  select 1 from public.current_delivery_document_outcomes h
  join public.dispatch_events e on e.id=h.event_id
  join public.dispatch_stops s on s.id=h.dispatch_stop_id and s.tenant_id=h.tenant_id
  join public.dispatch_trips t on t.id=s.dispatch_trip_id and t.tenant_id=h.tenant_id
  join public.drivers dr on dr.id=t.driver_id and dr.tenant_id=h.tenant_id
  join public.fiscal_documents f on f.id=h.fiscal_document_id and f.tenant_id=h.tenant_id
  join public.tenant_memberships m on m.tenant_id=h.tenant_id and m.user_id=auth.uid() and m.active and m.role::text='driver'
  where h.tenant_id=_tenant and h.load_id=_load and h.fiscal_document_id=_document and h.dispatch_stop_id=_stop
   and h.actor_id=auth.uid() and dr.user_id=auth.uid() and dr.active and t.actual_start_at is not null
   and t.status in('in_transit','in_progress','completed') and f.load_id=h.load_id and f.deleted_at is null
   and f.current_delivery_attempt_id is not distinct from h.delivery_attempt_id
   and (h.source='driver' or (h.source='operation' and e.payload->>'initiator'='driver_app'))
 );
$fn$;
revoke all on function private.driver_delivery_correction_allowed(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function public.get_driver_delivery_correction_context_v1(_stop_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare s public.dispatch_stops%rowtype;documents jsonb;begin
 select * into s from public._lock_driver_delivery_stop(_stop_id);
 select coalesce(jsonb_agg(jsonb_build_object(
  'document_id',h.fiscal_document_id,'invoice_number',f.invoice_number,'remitter',f.remitter,'remitter_cnpj',f.remitter_cnpj,'load_id',h.load_id,
  'correction_of',h.id,'revision',encode(sha256(convert_to(public._operation_document_context(h.tenant_id,h.load_id,h.fiscal_document_id)::text,'UTF8')),'hex'),
  'outcome',h.outcome,'receiver_name',coalesce(p.receiver_name,''),'receiver_document',coalesce(p.receiver_document,''),
  'delivery_date',(h.occurred_at at time zone 'America/Sao_Paulo')::date,
  'photo_paths',coalesce((select jsonb_agg(path) from jsonb_array_elements_text(coalesce(p.metadata->'photo_paths','[]'::jsonb)) path
   where not exists(select 1 from public.proof_of_delivery other where other.tenant_id=h.tenant_id and other.fiscal_document_id<>h.fiscal_document_id
    and (other.storage_path=path or other.metadata->'photo_paths' ? path))),'[]'::jsonb),
  'entry_mode',coalesce(e.payload->>'entry_mode',e.payload#>>'{delivery_request,details,entry_mode}','all_delivered'),
  'returned_items',coalesce((select jsonb_object_agg(q.key,q.value)
   from jsonb_each(coalesce(e.payload->'returned_items',e.payload#>'{delivery_request,details,returned_items}','{}'::jsonb)) q
   join public.current_load_items item on item.id::text=q.key and item.fiscal_document_id=h.fiscal_document_id and item.tenant_id=h.tenant_id and item.load_id=h.load_id),'{}'::jsonb),
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',li.id,'description',li.item_description,'quantity',li.quantity,'unit',to_jsonb(li)->>'unit') order by li.id)
   from public.current_load_items li where li.fiscal_document_id=h.fiscal_document_id and li.tenant_id=h.tenant_id and li.load_id=h.load_id),'[]'::jsonb)
 ) order by f.invoice_number,h.fiscal_document_id),'[]'::jsonb) into documents
 from public.current_delivery_document_outcomes h join public.fiscal_documents f on f.id=h.fiscal_document_id
 join public.dispatch_events e on e.id=h.event_id
 left join public.current_delivery_proofs p on p.fiscal_document_id=h.fiscal_document_id and p.tenant_id=h.tenant_id
 where h.dispatch_stop_id=s.id and h.tenant_id=s.tenant_id
  and private.driver_delivery_correction_allowed(h.tenant_id,h.load_id,h.fiscal_document_id,s.id);
 return jsonb_build_object('tenant_id',s.tenant_id,'actor_id',auth.uid(),'trip_id',s.dispatch_trip_id,'stop_id',s.id,'documents',documents);
end;$fn$;
revoke all on function public.get_driver_delivery_correction_context_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_driver_delivery_correction_context_v1(uuid) to authenticated;

-- Only a driver's own correction event can reset its receipt-conference flag.
-- All other metadata edits still require the existing operator permission.
do $patch$ declare body text;old text;replacement text;begin
 body:=pg_get_functiondef('public._validate_delivery_metadata_audit()'::regprocedure);
 old:='not coalesce(public.is_tenant_operator_or_admin(new.tenant_id),false)';
 replacement:='(not coalesce(public.is_tenant_operator_or_admin(new.tenant_id),false) and not (new.source=''outcome_correction'' and new.changes=''{"rec_canhoto":false}''::jsonb and exists(select 1 from public.dispatch_events driver_event where driver_event.id=new.source_event_id and driver_event.tenant_id=new.tenant_id and driver_event.created_by=auth.uid() and driver_event.event_type=''operation_document_correction'' and driver_event.payload->>''initiator''=''driver_app'' and private.driver_delivery_correction_allowed(new.tenant_id,new.load_id,new.fiscal_document_id,driver_event.dispatch_stop_id))))';
 if position(old in body)=0 then raise exception 'driver_metadata_audit_contract_changed';end if;
 execute replace(body,old,replacement);
end;$patch$;

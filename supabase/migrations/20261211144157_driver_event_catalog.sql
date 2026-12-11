set local lock_timeout='3s';
set local statement_timeout='30s';

create table public.driver_event_catalog (
 id uuid primary key,
 tenant_id uuid not null references public.tenants(id),
 label text not null check(length(btrim(label)) between 3 and 80),
 enabled boolean not null default true,
 revision integer not null default 1 check(revision>0),
 updated_by uuid not null,
 updated_at timestamptz not null default clock_timestamp()
);
create unique index driver_event_catalog_label_idx on public.driver_event_catalog(tenant_id,lower(btrim(label)));
alter table public.driver_event_catalog enable row level security;
revoke all on public.driver_event_catalog from public,anon,authenticated,service_role;
grant select on public.driver_event_catalog to authenticated;
create policy driver_event_catalog_read on public.driver_event_catalog for select to authenticated
 using(private.is_request_tenant_member(tenant_id) and (enabled or public.is_tenant_admin(tenant_id)));

create function public.save_driver_event_catalog_v1(_tenant_id uuid,_id uuid,_label text,_enabled boolean,_expected_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_row public.driver_event_catalog%rowtype;
begin
 if auth.uid() is null or not coalesce(private.is_request_tenant_member(_tenant_id),false)
   or not coalesce(public.is_tenant_admin(_tenant_id),false) then raise exception 'not_authorized' using errcode='42501'; end if;
 if _id is null or _label is null or length(btrim(_label)) not between 3 and 80 or _enabled is null or _expected_revision is null or _expected_revision<0 then
   raise exception 'invalid_event_catalog' using errcode='22023'; end if;
 if lower(btrim(_label))=any(array['solicitar reentrega','entregue','devolução parcial','devolucao parcial','devolução total','devolucao total','chegada no cliente','solicitar desconto','atualizar boleto','avaria','cliente recusou','coleta realizada','cliente estava fora','outros']) then
  raise exception 'Nome reservado a um evento padrão do motorista' using errcode='22023';end if;
 select * into v_row from public.driver_event_catalog where id=_id for update;
 if found then
   if v_row.tenant_id<>_tenant_id then raise exception 'not_authorized' using errcode='42501';end if;
   if v_row.revision=_expected_revision+1 and v_row.label=btrim(_label) and v_row.enabled=_enabled and v_row.updated_by=auth.uid() then return to_jsonb(v_row);end if;
   if v_row.revision<>_expected_revision then raise exception 'event_catalog_changed' using errcode='40001';end if;
   update public.driver_event_catalog set label=btrim(_label),enabled=_enabled,revision=revision+1,updated_by=auth.uid(),updated_at=clock_timestamp() where id=_id returning * into v_row;
 else
   if _expected_revision<>0 then raise exception 'event_catalog_changed' using errcode='40001';end if;
   insert into public.driver_event_catalog(id,tenant_id,label,enabled,updated_by) values(_id,_tenant_id,btrim(_label),_enabled,auth.uid()) returning * into v_row;
 end if;
 return to_jsonb(v_row);
end;$fn$;
revoke all on function public.save_driver_event_catalog_v1(uuid,uuid,text,boolean,integer) from public,anon,service_role;
grant execute on function public.save_driver_event_catalog_v1(uuid,uuid,text,boolean,integer) to authenticated;

create function public.driver_record_catalog_event_v1(_stop_id uuid,_catalog_event_id uuid,_details jsonb,_client_event_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_stop public.dispatch_stops%rowtype;v_catalog public.driver_event_catalog%rowtype;v_existing public.dispatch_events%rowtype;v_label text;v_subtype text;v_doc uuid;
 v_note text;v_photos jsonb;v_signature text;v_path text;v_prefix text;v_load uuid;v_client uuid;v_trip public.dispatch_trips%rowtype;v_event uuid;v_occurrence uuid;v_result jsonb;
begin
 if auth.uid() is null then raise exception 'not_authorized' using errcode='42501';end if;
 select * into v_stop from public._lock_driver_delivery_stop(_stop_id);
 if not coalesce(private.is_request_tenant_member(v_stop.tenant_id),false) then raise exception 'not_authorized' using errcode='42501';end if;
 if _client_event_id is null or _details is null or jsonb_typeof(_details)<>'object' then raise exception 'invalid_event' using errcode='22023';end if;
 if (_catalog_event_id is null and (_details->>'event_subtype' is distinct from 'solicitar_reentrega' or _details->>'catalog_event_id' is not null))
   or (_catalog_event_id is not null and (_details->>'catalog_event_id' is distinct from _catalog_event_id::text or _details->>'event_subtype' is distinct from 'custom:'||_catalog_event_id::text)) then
  raise exception 'invalid_event_catalog' using errcode='22023';end if;
 -- Replay immutable evidence before consulting a renamed/disabled catalog entry.
 select * into v_existing from public.dispatch_events where tenant_id=v_stop.tenant_id and created_by=auth.uid()
   and payload->>'client_event_id'=_client_event_id::text and payload ? 'delivery_result' order by event_at desc,id desc limit 1;
 if found then
   if v_existing.dispatch_stop_id<>_stop_id or v_existing.payload->'delivery_request' is distinct from jsonb_build_object('kind','note','event_type','outros','details',_details) then
     raise exception 'event_request_reused' using errcode='23505';end if;
   return (v_existing.payload->'delivery_result')||jsonb_build_object('replayed',true);
 end if;
 if _catalog_event_id is null then v_label:='SOLICITAR REENTREGA';v_subtype:='solicitar_reentrega';
 else
   select * into v_catalog from public.driver_event_catalog where id=_catalog_event_id and tenant_id=v_stop.tenant_id and enabled;
   if not found then raise exception 'event_catalog_unavailable' using errcode='22023';end if;
   v_label:=v_catalog.label;v_subtype:='custom:'||v_catalog.id::text;
   if _details->>'catalog_event_id' is distinct from v_catalog.id::text then raise exception 'invalid_event_catalog' using errcode='22023';end if;
 end if;
 if _details->>'event_label' is distinct from v_label or _details->>'event_subtype' is distinct from v_subtype then raise exception 'event_catalog_changed' using errcode='40001';end if;
 v_doc:=nullif(_details->>'target_document_id','')::uuid;
 if v_doc is null or not exists(select 1 from public.dispatch_stop_documents where dispatch_stop_id=_stop_id and tenant_id=v_stop.tenant_id and fiscal_document_id=v_doc) then
   raise exception 'event_document_not_in_stop' using errcode='42501';end if;
 v_note:=nullif(btrim(_details->>'notes'),'');
 if jsonb_typeof(_details->'notes') is distinct from 'string' or v_note is null or length(v_note) not between 3 and 2000 or octet_length(_details::text)>131072 then raise exception 'invalid_event_notes' using errcode='22023';end if;
 v_photos:=coalesce(_details->'photo_paths','[]'::jsonb);v_signature:=nullif(btrim(_details->>'signature_path'),'');
 if jsonb_typeof(v_photos)<>'array' or jsonb_array_length(v_photos)>5 or exists(select 1 from jsonb_array_elements(v_photos) p where jsonb_typeof(p)<>'string') then raise exception 'invalid_event_photos' using errcode='22023';end if;
 v_prefix:=v_stop.tenant_id::text||'/deliveries/'||v_stop.dispatch_trip_id::text||'/'||_stop_id::text||'/';
 for v_path in select value from jsonb_array_elements_text(v_photos) union all select v_signature where v_signature is not null loop
  if length(v_path)>500 or position('..' in v_path)>0 or left(v_path,length(v_prefix))<>v_prefix or not exists(select 1 from storage.objects where bucket_id='receipts' and name=v_path) then raise exception 'event_photo_not_in_stop' using errcode='42501';end if;
 end loop;
 select * into v_trip from public.dispatch_trips where id=v_stop.dispatch_trip_id and tenant_id=v_stop.tenant_id;
 select coalesce(sd.load_id,f.load_id,v_trip.load_id),coalesce(v_stop.client_id,f.client_id) into v_load,v_client from public.dispatch_stop_documents sd
  join public.fiscal_documents f on f.id=sd.fiscal_document_id and f.tenant_id=sd.tenant_id where sd.dispatch_stop_id=_stop_id and sd.tenant_id=v_stop.tenant_id and f.id=v_doc limit 1;
 -- Narrow communication writer also supports a completed trip. It never reopens it.
 insert into public.operational_events(tenant_id,client_id,load_id,vehicle_id,driver_id,dispatch_trip_id,dispatch_stop_id,fiscal_document_id,
  event_type,severity,description,visible_to_client,client_action_required,public_status,payload,created_by,report_details)
 values(v_stop.tenant_id,v_client,v_load,v_trip.vehicle_id,v_trip.driver_id,v_trip.id,_stop_id,v_doc,'outros','medium',v_note,false,false,'reported_by_driver',
  jsonb_build_object('source','driver_app','scope','stop','approval_granted',false),auth.uid(),_details||jsonb_build_object('label',v_label,'stop_name',v_stop.destination,'has_photo',jsonb_array_length(v_photos)>0)) returning id into v_occurrence;
 v_result:=jsonb_build_object('operational_event_id',v_occurrence,'replayed',false);
 insert into public.dispatch_events(tenant_id,dispatch_trip_id,dispatch_stop_id,event_type,notes,payload,created_by)
 values(v_stop.tenant_id,v_trip.id,_stop_id,'delivery_note',v_note,_details||jsonb_build_object('client_event_id',_client_event_id,
  'delivery_request',jsonb_build_object('kind','note','event_type','outros','details',_details)),auth.uid()) returning id into v_event;
 v_result:=v_result||jsonb_build_object('event_id',v_event);
 update public.dispatch_events set payload=payload||jsonb_build_object('delivery_result',v_result) where id=v_event and tenant_id=v_stop.tenant_id;
 return v_result;
end;$fn$;
revoke all on function public.driver_record_catalog_event_v1(uuid,uuid,jsonb,uuid) from public,anon,service_role;
grant execute on function public.driver_record_catalog_event_v1(uuid,uuid,jsonb,uuid) to authenticated;

-- Bounded global inbox: avoid scanning routine delivered events every poll.
create index operational_events_driver_alerts_idx on public.operational_events(tenant_id,created_at desc,id desc)
 where resolved_at is null and payload->>'source'='driver_app' and event_type<>'delivered';

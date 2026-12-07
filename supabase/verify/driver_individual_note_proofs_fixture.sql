begin;
set local statement_timeout='30s';
do $guard$ begin
 if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then raise exception 'isolated_seed_required';end if;
end;$guard$;
-- Attach a second invoice through the real operator composition API.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
insert into public.fiscal_documents(id,tenant_id,document_type,invoice_number,status,weight_kg,pallet_count,value,remitter,delivery_meta) values
 ('94000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','inbound','QA-PRODUCTS-NATIVE','confirmed',90,3,180,'Fornecedor B QA',
 '{"invoice_products":{"version":1,"items":[{"line":1,"code":"SAB","description":"Sabonete","quantity":12,"unit":"CX","total":120},{"line":2,"code":"DES","description":"Desodorante","quantity":3,"unit":"UN","total":60}]}}');
-- The shared paging seed has a stop-document link but no physical allocation.
-- Complete only that synthetic graph before exercising the guarded operator API.
insert into public.load_items(tenant_id,load_id,fiscal_document_id,item_description,quantity,pallet_count,weight_kg,volume_m3)
select d.tenant_id,d.load_id,d.fiscal_document_id,'Produto sintetico do baseline',1,0,0,0
from public.dispatch_stop_documents d join public.dispatch_stops s on s.id=d.dispatch_stop_id
where s.dispatch_trip_id='80000000-0000-4000-8000-000000000001'
 and not exists(select 1 from public.load_items i where i.fiscal_document_id=d.fiscal_document_id);
set local role authenticated;
do $attach$ declare tenant constant uuid:='20000000-0000-4000-8000-000000000001';load_id constant uuid:='70000000-0000-4000-8000-000000000001';doc constant uuid:='94000000-0000-4000-8000-000000000001';context jsonb;begin
 context:=public.get_load_document_change_context(tenant,load_id,array[doc]);
 perform public.change_load_documents_v2(jsonb_build_object('tenant_id',tenant,'load_id',load_id,'document_ids',jsonb_build_array(doc),'request_id',gen_random_uuid(),'action','attach','revision',context->>'revision','reason','QA produtos individuais','target_stop',jsonb_build_object('mode','existing','stop_id','82000000-0000-4000-8000-000000000001')));
end;$attach$;
select public.assign_fiscal_documents_to_load_v2('20000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001',array['94000000-0000-4000-8000-000000000001'::uuid]);

reset role;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $start$ declare t constant uuid:='80000000-0000-4000-8000-000000000001';payload jsonb;begin
 perform public.driver_save_checklist(t,'pre','{"schema_version":2,"checklist_model":"vehicle_readiness_v1","checked_items":[0,1,2,3,4,5],"total_items":6,"answers":[true,true,true,true,true,true],"expected_checklist_id":null,"expected_boundary_id":null}'::jsonb);
 perform public.driver_update_trip_cargo_v1('20000000-0000-4000-8000-000000000001',t,gen_random_uuid(),'accept','{"vehicle_id":"50000000-0000-4000-8000-000000000001"}'::jsonb);
 select jsonb_build_object('confirm_all_documents',true,'expected_updated_at',updated_at) into payload from public.trip_cargo_controls where dispatch_trip_id=t;
 perform public.driver_update_trip_cargo_v1('20000000-0000-4000-8000-000000000001',t,gen_random_uuid(),'quick_confirm',payload);
 perform public.driver_update_trip_cargo_v1('20000000-0000-4000-8000-000000000001',t,gen_random_uuid(),'mark_departed','{}'::jsonb);
 perform public.driver_start_trip(t);
 perform public.driver_mark_arrival('82000000-0000-4000-8000-000000000001',-15.802,-43.313,8);
end;$start$;
reset role;
insert into storage.buckets(id,name,public) values('receipts','receipts',false) on conflict(id) do nothing;
update public.dispatch_stops set status='pending',actual_arrival_at=null where id='82000000-0000-4000-8000-000000000001';
insert into storage.objects(bucket_id,name)
 select 'receipts',d.tenant_id::text||'/deliveries/80000000-0000-4000-8000-000000000001/'||d.dispatch_stop_id::text||'/receipt/'||kind||'/'||d.fiscal_document_id::text||'.jpg'
 from public.dispatch_stop_documents d cross join unnest(array['original','processed']) kind where d.dispatch_stop_id='82000000-0000-4000-8000-000000000001';
set local role authenticated;
do $individual$
declare tenant constant uuid:='20000000-0000-4000-8000-000000000001';trip constant uuid:='80000000-0000-4000-8000-000000000001';
 stop constant uuid:='82000000-0000-4000-8000-000000000001';prefix text;details jsonb;request uuid;result jsonb;again jsonb;doc record;revision jsonb;first_doc uuid;before_status text;
begin
 if (select count(*) from public.dispatch_stop_documents where dispatch_stop_id=stop)<2 then raise exception 'two_invoice_fixture_required';end if;
 for doc in select fiscal_document_id from public.dispatch_stop_documents where dispatch_stop_id=stop order by fiscal_document_id loop
  select status into before_status from public.dispatch_stops where id=stop;
  prefix:=tenant::text||'/deliveries/'||trip::text||'/'||stop::text||'/receipt/';request:=gen_random_uuid();
 details:=jsonb_build_object('receiver_name','Recebedor sintetico sem assinatura desenhada','notes','Entrega de fixture revisada',
 'signature_path',null,'photo_paths',jsonb_build_array(prefix||'processed/'||doc.fiscal_document_id::text||'.jpg'),
 'receipt_original_path',prefix||'original/'||doc.fiscal_document_id::text||'.jpg','receipt_processed_path',prefix||'processed/'||doc.fiscal_document_id::text||'.jpg',
 'receipt_original_hash',repeat('a',64),'receipt_processed_hash',repeat('b',64),'receipt_scan_mode','document_scan',
 'receipt_scan_quality',jsonb_build_object('accepted',true,'requiresConfirmation',false,'sourceWidth',2400,'sourceHeight',3200,
 'processedWidth',1900,'processedHeight',2800,'brightness',180,'contrast',40,'sharpness',12,'glareRatio',0.01,'edgeCutRisk',false,
 'estimatedDpi',422,'processingMs',100,'warnings','[]'::jsonb,'rejectionReasons','[]'::jsonb),
 'receipt_quality_confirmed',true,'latitude',-15.802,'longitude',-43.313,'accuracy_m',8,'captured_at',clock_timestamp(),
 'fiscal_snapshot',public.get_driver_delivery_fiscal_snapshot_v1(tenant,trip,stop));

  details:=details||jsonb_build_object('target_document_id',doc.fiscal_document_id,'entry_mode','all_delivered','delivery_date',((clock_timestamp() at time zone 'America/Sao_Paulo')::date-2)::text);
  begin
   perform public.driver_record_delivery_outcome(stop,'delivered',details||'{"photo_paths":[]}'::jsonb,gen_random_uuid(),before_status);
   raise exception 'mandatory_photo_bypassed';
  exception when invalid_parameter_value then null;end;
  if first_doc is null then
   first_doc:=doc.fiscal_document_id;
   -- A successful optional event is rolled back inside its own subtransaction.
   begin
    result:=public.driver_record_delivery_outcome(stop,'delivered',jsonb_build_object('target_document_id',doc.fiscal_document_id,'entry_mode','event','receiver_name','Evento sem foto QA','delivery_date',((clock_timestamp() at time zone 'America/Sao_Paulo')::date-2)::text,'photo_paths','[]'::jsonb,'fiscal_snapshot',public.get_driver_delivery_fiscal_snapshot_v1(tenant,trip,stop)),gen_random_uuid(),before_status);
    if result->>'event_id' is null or result->'conflict'='true'::jsonb then raise exception 'optional_event_failed';end if;
    raise exception 'rollback_optional_event' using errcode='Z0001';
   exception when sqlstate 'Z0001' then null;end;
  end if;
  result:=public.driver_record_delivery_outcome(stop,'delivered',details,request,before_status);
  set constraints all immediate;
  set constraints all deferred;
  again:=public.driver_record_delivery_outcome(stop,'delivered',details,request,before_status);
  if result->'applied_document_ids' is distinct from jsonb_build_array(doc.fiscal_document_id) or again->'replayed' is distinct from 'true'::jsonb then raise exception 'invoice_scope_or_replay_failed';end if;
 end loop;
 revision:=public.get_driver_delivery_correction_context_v1(stop);
 select value into revision from jsonb_array_elements(revision->'documents') where value->>'document_id'=first_doc::text;
 if revision is null then raise exception 'completed_delivery_not_editable';end if;
 details:=jsonb_build_object('tenant_id',tenant,'load_id',revision->>'load_id','document_id',first_doc,'stop_id',stop,'request_id',gen_random_uuid(),
  'revision',revision->>'revision','correction_of',revision->>'correction_of','outcome','delivered','reason','Recebedor corrigido pelo motorista QA','receiver_name','Recebedor corrigido QA','receiver_document','',
  'occurred_at',clock_timestamp(),'delivery_date',((clock_timestamp() at time zone 'America/Sao_Paulo')::date-1)::text,'entry_mode','all_delivered','photo_paths',revision->'photo_paths','returned_items','{}'::jsonb);
 result:=public.driver_correct_delivery_outcome_v1(details);again:=public.driver_correct_delivery_outcome_v1(details);
 if result->>'correction_id' is null or again->'replayed' is distinct from 'true'::jsonb or result->>'event_id'<>again->>'event_id' then raise exception 'driver_correction_or_replay_failed';end if;
end;$individual$;
reset role;
set constraints all immediate;
do $verify$ declare n integer;begin
 select count(*) into n from public.dispatch_stop_documents where dispatch_stop_id='82000000-0000-4000-8000-000000000001';
 if (select count(*) from public.proof_of_delivery where dispatch_stop_id='82000000-0000-4000-8000-000000000001' and is_active)<>n then raise exception 'invoice_proofs_missing';end if;
 if exists(select 1 from public.delivery_receipts r join public.delivery_receipt_documents rd on rd.receipt_id=r.id join public.delivery_document_references d on d.id=rd.document_reference_id
  join public.proof_of_delivery p on p.metadata->>'event_id'=r.delivery_event_id::text and p.dispatch_stop_id=r.dispatch_stop_id
  where r.dispatch_stop_id='82000000-0000-4000-8000-000000000001' and d.fiscal_document_id is not null and d.fiscal_document_id<>p.fiscal_document_id) then raise exception 'receipt_index_replicated_to_other_invoice';end if;
 if (select count(*) from public.delivery_document_corrections c join public.delivery_document_outcomes h on h.id=c.corrected_outcome_id where h.dispatch_stop_id='82000000-0000-4000-8000-000000000001')<>1 then raise exception 'correction_history_missing';end if;
 if not exists(select 1 from public.proof_of_delivery where dispatch_stop_id='82000000-0000-4000-8000-000000000001' and not is_active and retired_event_id is not null) then raise exception 'old_proof_not_preserved';end if;
 if (select count(*) from public.delivery_receipts where dispatch_stop_id='82000000-0000-4000-8000-000000000001')<n+1 then raise exception 'receipt_version_index_missing';end if;
 if has_function_privilege('anon','public.driver_correct_delivery_outcome_v1(jsonb)','execute') or has_function_privilege('authenticated','private.driver_delivery_correction_allowed(uuid,uuid,uuid,uuid)','execute') then raise exception 'correction_access_expanded';end if;
end;$verify$;
rollback;

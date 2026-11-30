-- Rollback-only PostgreSQL test, exclusively for the existing disposable CI seed.
begin;
set local statement_timeout='30s';
do $guard$ begin
 if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then
  raise exception 'isolated_seed_required';end if;
end;$guard$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
insert into public.fiscal_documents(id,tenant_id,document_type,invoice_number,status,weight_kg,pallet_count,value,delivery_meta) values
 ('94000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','inbound','QA-PRODUCTS-NATIVE','confirmed',90,3,180,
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
do $products$ begin
 if (select count(*) from public.load_items where fiscal_document_id='94000000-0000-4000-8000-000000000001')<>2
  or (select sum(weight_kg) from public.load_items where fiscal_document_id='94000000-0000-4000-8000-000000000001')<>90
  or (select sum(pallet_count) from public.load_items where fiscal_document_id='94000000-0000-4000-8000-000000000001')<>3
  or not exists(select 1 from public.load_items where fiscal_document_id='94000000-0000-4000-8000-000000000001' and source_product->>'code'='DES' and quantity=3)
  or (select value from public.fiscal_documents where id='94000000-0000-4000-8000-000000000001')<>180 then
  raise exception 'invoice_product_native_assignment_failed';end if;
end;$products$;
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
end;$start$;
reset role;
update public.dispatch_stops set status='pending',actual_arrival_at=null,latitude=null,longitude=null
 where id='82000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$declare s constant uuid:='82000000-0000-4000-8000-000000000001';a uuid;b uuid;p jsonb;
begin
 begin
  perform public.driver_mark_arrival(s,-15.802,-43.313,151);
  raise exception 'invalid_gps_accepted';
 exception when invalid_parameter_value then null;end;
 a:=public.driver_mark_arrival(s,-15.802,-43.313,20);
 b:=public.driver_mark_arrival(s,-15.802,-43.313,20);
 if a is distinct from b then raise exception 'arrival_replay_not_idempotent';end if;
 select payload into p from public.dispatch_events where id=a;
 if p->>'location_verification'<>'driver_gps_unverified_destination'
  or p->'geofence_verified' is distinct from 'false'::jsonb then
  raise exception 'unmapped_arrival_not_audited';end if;
 if not exists(select 1 from public.dispatch_stops where id=s and status='arrived'
  and actual_arrival_at is not null and latitude is null and longitude is null) then
  raise exception 'arrival_missing_or_destination_fabricated';end if;
 perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
 begin
  perform public.driver_mark_arrival(s,-15.802,-43.313,20);
  raise exception 'non_driver_arrival_accepted';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
savepoint mapped_geofence_test;
update public.dispatch_stops set status='pending',actual_arrival_at=null,latitude=-15.802,longitude=-43.313
 where id='82000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
set local role authenticated;
do $$begin
 begin
  perform public.driver_mark_arrival('82000000-0000-4000-8000-000000000001',-20,-47,20);
  raise exception 'mapped_geofence_bypassed';
 exception when check_violation then null;end;
end $$;
rollback to savepoint mapped_geofence_test;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
-- Execute the actual receipt outcome and its replay after an unmapped arrival.
reset role;
insert into storage.buckets(id,name,public) values('receipts','receipts',false) on conflict(id) do nothing;
insert into storage.objects(bucket_id,name) values
 ('receipts','20000000-0000-4000-8000-000000000001/deliveries/80000000-0000-4000-8000-000000000001/82000000-0000-4000-8000-000000000001/receipt/original/synthetic.jpg'),
 ('receipts','20000000-0000-4000-8000-000000000001/deliveries/80000000-0000-4000-8000-000000000001/82000000-0000-4000-8000-000000000001/receipt/processed/synthetic.jpg');
set local role authenticated;
do $delivery$
declare tenant constant uuid:='20000000-0000-4000-8000-000000000001';trip constant uuid:='80000000-0000-4000-8000-000000000001';
 stop constant uuid:='82000000-0000-4000-8000-000000000001';prefix text;details jsonb;request uuid:=gen_random_uuid();result jsonb;again jsonb;
begin
 -- Recover a saved departure before the terminal delivery closes the stop.
 if public.driver_register_departure(stop,null) is distinct from public.driver_register_departure(stop,null) then
  raise exception 'unmapped_departure_replay_failed';end if;
 prefix:=tenant::text||'/deliveries/'||trip::text||'/'||stop::text||'/receipt/';
 details:=jsonb_build_object('receiver_name','Recebedor sintetico sem assinatura desenhada','notes','Entrega de fixture revisada',
 'signature_path',null,'photo_paths',jsonb_build_array(prefix||'processed/synthetic.jpg'),
 'receipt_original_path',prefix||'original/synthetic.jpg','receipt_processed_path',prefix||'processed/synthetic.jpg',
 'receipt_original_hash',repeat('a',64),'receipt_processed_hash',repeat('b',64),'receipt_scan_mode','document_scan',
 'receipt_scan_quality',jsonb_build_object('accepted',true,'requiresConfirmation',false,'sourceWidth',2400,'sourceHeight',3200,
 'processedWidth',1900,'processedHeight',2800,'brightness',180,'contrast',40,'sharpness',12,'glareRatio',0.01,'edgeCutRisk',false,
 'estimatedDpi',422,'processingMs',100,'warnings','[]'::jsonb,'rejectionReasons','[]'::jsonb),
 'receipt_quality_confirmed',true,'latitude',-15.802,'longitude',-43.313,'accuracy_m',8,'captured_at',clock_timestamp(),
 'fiscal_snapshot',public.get_driver_delivery_fiscal_snapshot_v1(tenant,trip,stop));
 details:=details||jsonb_build_object('returned_items',(select jsonb_object_agg(id::text,1) from public.load_items where fiscal_document_id='94000000-0000-4000-8000-000000000001' and source_product->>'code'='DES'));
 result:=public.driver_record_delivery_outcome(stop,'partial_delivery',details,request,'arrived');
 if result->'conflict'='true'::jsonb or result->>'event_id' is null then raise exception 'signatureless_delivery_not_recorded';end if;
 again:=public.driver_record_delivery_outcome(stop,'partial_delivery',details,request,'arrived');
 if again->'replayed' is distinct from 'true'::jsonb or again->>'event_id'<>result->>'event_id' then raise exception 'signatureless_delivery_replay_failed';end if;
end;$delivery$;
reset role;
do $verify$ declare items jsonb;begin
 select public._delivery_redelivery_remainder(id)->'items' into items from public.delivery_document_outcomes where fiscal_document_id='94000000-0000-4000-8000-000000000001';
 if jsonb_array_length(items)<>1 or items->0->>'remaining_quantity'<>'1' or not exists(select 1 from public.load_items where id=(items->0->>'id')::uuid and source_product->>'code'='DES') then raise exception 'partial_return_product_identity_lost';end if;
 if not exists(select 1 from public.delivery_receipts where dispatch_stop_id='82000000-0000-4000-8000-000000000001' and original_path like '%/receipt/original/synthetic.jpg') then raise exception 'partial_receipt_missing';end if;
end;$verify$;
rollback;

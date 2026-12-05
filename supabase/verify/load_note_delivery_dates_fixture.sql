-- Seven-user disposable native CI seed only; no real deliveries or fiscal issuance.
begin;
set local statement_timeout='30s';
do $guard$ begin
 if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then raise exception 'isolated_seed_required';end if;
end;$guard$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
-- Paging seed has document links but no physical products. Supply explicit,
-- synthetic quantities for this partial-return scenario, on the same attempt.
insert into public.load_items(tenant_id,load_id,fiscal_document_id,delivery_attempt_id,item_description,quantity,pallet_count,weight_kg,volume_m3)
select d.tenant_id,d.load_id,d.fiscal_document_id,d.delivery_attempt_id,'Produto de teste de devolução',4,0,0,0
from public.dispatch_stop_documents d where d.dispatch_stop_id='82000000-0000-4000-8000-000000000001'
 and not exists(select 1 from public.load_items i where i.tenant_id=d.tenant_id and i.load_id=d.load_id and i.fiscal_document_id=d.fiscal_document_id and i.delivery_attempt_id is not distinct from d.delivery_attempt_id);
set local role authenticated;
do $start$ declare t constant uuid:='80000000-0000-4000-8000-000000000001';p jsonb;begin
 perform public.driver_save_checklist(t,'pre','{"schema_version":2,"checklist_model":"vehicle_readiness_v1","checked_items":[0,1,2,3,4,5],"total_items":6,"answers":[true,true,true,true,true,true],"expected_checklist_id":null,"expected_boundary_id":null}');
 perform public.driver_update_trip_cargo_v1('20000000-0000-4000-8000-000000000001',t,gen_random_uuid(),'accept','{"vehicle_id":"50000000-0000-4000-8000-000000000001"}');
 select jsonb_build_object('confirm_all_documents',true,'expected_updated_at',updated_at) into p from public.trip_cargo_controls where dispatch_trip_id=t;
 perform public.driver_update_trip_cargo_v1('20000000-0000-4000-8000-000000000001',t,gen_random_uuid(),'quick_confirm',p);
 perform public.driver_update_trip_cargo_v1('20000000-0000-4000-8000-000000000001',t,gen_random_uuid(),'mark_departed','{}');
 perform public.driver_start_trip(t);
end;$start$;
reset role;
update public.dispatch_stops set status='pending',actual_arrival_at=null,latitude=-15.802,longitude=-43.313 where id='82000000-0000-4000-8000-000000000001';
savepoint manual_arrival;
set local role authenticated;
do $arrival$ declare s constant uuid:='82000000-0000-4000-8000-000000000001';a uuid;b uuid;p jsonb;begin
 a:=public.driver_mark_arrival(s,-20,-47,5000);b:=public.driver_mark_arrival(s,null,null,null);
 if a is distinct from b then raise exception 'manual_arrival_replay_failed';end if;
 select payload into p from public.dispatch_events where id=a;
 if p->'geofence_verified' is distinct from 'false'::jsonb or p->>'location_verification'<>'driver_manual_unverified' then raise exception 'manual_report_claimed_verified_location';end if;
end;$arrival$;
rollback to savepoint manual_arrival;
-- Also exercise NULL coordinates through the actual arrival gateway.
set local role authenticated;
select public.driver_mark_arrival('82000000-0000-4000-8000-000000000001',null,null,null);
rollback to savepoint manual_arrival;
reset role;
create temporary table flexible_return_items as select jsonb_object_agg(id::text,quantity/2) items from public._delivery_items_for_stop('82000000-0000-4000-8000-000000000001');
do $items$ begin if (select items from flexible_return_items) is null then raise exception 'fixture_products_required';end if;end;$items$;
grant select on flexible_return_items to authenticated;
savepoint partial_outcome;
set local role authenticated;
do $partial$ declare t constant uuid:='20000000-0000-4000-8000-000000000001';tr constant uuid:='80000000-0000-4000-8000-000000000001';s constant uuid:='82000000-0000-4000-8000-000000000001';p jsonb;r jsonb;begin
 p:=jsonb_build_object('delivery_date',((clock_timestamp() at time zone 'America/Sao_Paulo')::date-4)::text,'receiver_name','Recebedor QA','notes','Devolução parcial conferida','photo_paths','[]'::jsonb,'returned_items',(select items from flexible_return_items),'fiscal_snapshot',public.get_driver_delivery_fiscal_snapshot_v1(t,tr,s));
 r:=public.driver_record_delivery_outcome(s,'partial_delivery',p,gen_random_uuid(),'pending');
 if r->>'event_id' is null or r->'conflict'='true'::jsonb then raise exception 'optional_partial_not_confirmed: %',r;end if;
 if not exists(select 1 from public.dispatch_stops where id=s and status='partial_delivery' and actual_arrival_at is null) then raise exception 'partial_invented_arrival_or_failed';end if;
end;$partial$;
rollback to savepoint partial_outcome;
set local role authenticated;
do $delivery$ declare t constant uuid:='20000000-0000-4000-8000-000000000001';tr constant uuid:='80000000-0000-4000-8000-000000000001';s constant uuid:='82000000-0000-4000-8000-000000000001';p jsonb;r jsonb;again jsonb;req uuid:=gen_random_uuid();begin
 p:=jsonb_build_object('delivery_date',((clock_timestamp() at time zone 'America/Sao_Paulo')::date-4)::text,'receiver_name','Recebedor sem canhoto QA','photo_paths','[]'::jsonb,'fiscal_snapshot',public.get_driver_delivery_fiscal_snapshot_v1(t,tr,s));
 begin perform public.driver_record_delivery_outcome(s,'delivered',p||'{"receiver_name":""}',gen_random_uuid(),'pending');raise exception 'receiver_requirement_removed';exception when invalid_parameter_value then null;end;
 begin perform public.driver_record_delivery_outcome(s,'delivered',p||jsonb_build_object('photo_paths',jsonb_build_array('other-tenant/foreign.jpg')),gen_random_uuid(),'pending');raise exception 'foreign_photo_accepted';exception when insufficient_privilege then null;end;
 r:=public.driver_record_delivery_outcome(s,'delivered',p,req,'pending');again:=public.driver_record_delivery_outcome(s,'delivered',p,req,'pending');
 if r->>'event_id' is null or r->'conflict'='true'::jsonb or again->'replayed' is distinct from 'true'::jsonb or again->>'event_id'<>r->>'event_id' then raise exception 'optional_delivery_or_replay_failed';end if;
end;$delivery$;
reset role;
set constraints all immediate;
do $verify$ begin
 if not exists(select 1 from public.delivery_document_outcomes where dispatch_stop_id='82000000-0000-4000-8000-000000000001' and (occurred_at at time zone 'America/Sao_Paulo')::date=(clock_timestamp() at time zone 'America/Sao_Paulo')::date-4) then raise exception 'actual_delivery_date_not_in_history';end if;
 if exists(select 1 from public.dispatch_events where dispatch_stop_id='82000000-0000-4000-8000-000000000001' and payload?'delivery_result' and (event_at at time zone 'America/Sao_Paulo')::date<>(clock_timestamp() at time zone 'America/Sao_Paulo')::date) then raise exception 'registration_clock_rewritten';end if;
 if not exists(select 1 from public.proof_of_delivery where dispatch_stop_id='82000000-0000-4000-8000-000000000001' and (received_at at time zone 'America/Sao_Paulo')::date=(clock_timestamp() at time zone 'America/Sao_Paulo')::date-4) then raise exception 'actual_delivery_date_not_in_proof';end if;
 if not exists(select 1 from public.loads where id='70000000-0000-4000-8000-000000000001' and status='delivered') or not exists(select 1 from public.dispatch_trips where id='80000000-0000-4000-8000-000000000001' and status='completed') then raise exception 'optional_delivery_did_not_close_operation';end if;
 if not exists(select 1 from public.proof_of_delivery where dispatch_stop_id='82000000-0000-4000-8000-000000000001' and receiver_name='Recebedor sem canhoto QA' and status='missing' and storage_path is null and metadata->>'evidence_mode'='receiver_declaration') then raise exception 'receiver_declaration_not_recorded_honestly';end if;
 if exists(select 1 from public.dispatch_stops where id='82000000-0000-4000-8000-000000000001' and actual_arrival_at is not null) then raise exception 'arrival_fabricated';end if;
 if has_function_privilege('anon','public.driver_record_delivery_outcome(uuid,text,jsonb,uuid,text)','execute') then raise exception 'anonymous_delivery_allowed';end if;
end;$verify$;
reset role;
select set_config('request.jwt.claim.sub',(select user_id::text from public.tenant_memberships where tenant_id='20000000-0000-4000-8000-000000000001' and active and role::text in('owner','admin','operator') order by user_id limit 1),true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'role','authenticated','active_tenant_id','20000000-0000-4000-8000-000000000001')::text,true);
set local role authenticated;
do $reader$ declare p jsonb;l uuid;entry jsonb;begin
 select load_id into strict l from public.dispatch_stop_documents where dispatch_stop_id='82000000-0000-4000-8000-000000000001' limit 1;
 p:=public.get_load_operational_documents('20000000-0000-4000-8000-000000000001',l);
 for entry in select value from jsonb_array_elements(p->'documents') loop
  if entry->>'status'='delivered' and (entry#>>'{operational_outcome,outcome}' is distinct from 'delivered'
   or entry#>>'{operational_outcome,delivery_date}' is distinct from ((clock_timestamp() at time zone 'America/Sao_Paulo')::date-4)::text
   or entry#>>'{operational_outcome,delivery_date_precision}' is distinct from 'day'
   or entry#>>'{operational_outcome,occurred_at}' is null) then raise exception 'load_note_delivery_date_missing';end if;
 end loop;
 begin perform public.get_load_operational_documents('20000000-0000-4000-8000-000000000002',l);raise exception 'cross_tenant_read_allowed';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.get_load_operational_documents(uuid,uuid)','execute') then raise exception 'anonymous_read_allowed';end if;
end;$reader$;
rollback;

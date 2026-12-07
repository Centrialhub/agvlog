begin;
set local statement_timeout='30s';
do $guard$ begin
 if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then raise exception 'isolated_seed_required';end if;
 if exists(select 1 from public.vehicle_tracker_links where tenant_id='20000000-0000-4000-8000-000000000001' and vehicle_id='50000000-0000-4000-8000-000000000001') then raise exception 'untracked_seed_vehicle_required';end if;
end;$guard$;
insert into public.tenant_feature_policy(tenant_id,feature_key,enabled) values
 ('20000000-0000-4000-8000-000000000001','ssx_enabled',true),
 ('20000000-0000-4000-8000-000000000001','ssx_kill_switch',false)
on conflict(tenant_id,feature_key) do update set enabled=excluded.enabled;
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
do $assert$ begin
 if not exists(select 1 from public.dispatch_trips where id='80000000-0000-4000-8000-000000000001' and status in ('in_transit','in_progress') and tracker_link_id is null) then raise exception 'untracked_start_failed';end if;
 if has_function_privilege('authenticated','private.bind_dispatch_trip_tracker()','execute') or has_function_privilege('anon','private.bind_dispatch_trip_tracker()','execute') then raise exception 'tracker_binding_privilege_leak';end if;
end;$assert$;
rollback;

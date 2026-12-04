-- Disposable seven-user CI seed only. Read projections, no real shipments or fiscal issuance.
begin;
set local statement_timeout='30s';
do $guard$ begin
 if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then raise exception 'isolated_seed_required';end if;
end;$guard$;
insert into public.clients(id,tenant_id,company_name,tax_id,active) values('40000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000001','Fornecedor sintetico do portal','14998371003134',true);
update public.client_portal_access set active=false where user_id='10000000-0000-4000-8000-000000000004';
insert into public.client_portal_access(tenant_id,user_id,client_id,access_type,active,can_view_financial,can_view_vehicle_live,can_view_driver_contact,can_download_documents)
 values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000099','full',true,false,false,false,true);
insert into private.portal_cnpj_enrollments(cnpj,tenant_id,client_id,created_by,activated_at,user_id)
 values('14998371003134','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000099','10000000-0000-4000-8000-000000000006',now(),'10000000-0000-4000-8000-000000000004');
update public.fiscal_documents set status='confirmed',remitter_cnpj='14998371003134' where id='90000000-0000-4000-8000-000000000001';
update public.fiscal_documents set remitter_cnpj='14998371003215' where id=md5('agvlog-e2e-fiscal-document-a-1')::uuid;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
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
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $portal$ declare t constant uuid:='20000000-0000-4000-8000-000000000001';c constant uuid:='40000000-0000-4000-8000-000000000099';d constant uuid:='90000000-0000-4000-8000-000000000001';s jsonb;u jsonb;shipments jsonb;tracking jsonb;detail jsonb;begin
 s:=public.get_client_portal_summary_v2(t,c);u:=public.get_client_portal_upcoming_deliveries_v2(t,c,200);
 shipments:=public.search_client_portal_shipments_v2(t,c,null,array['in_transit'],null,null,null,null,null,null,200,0);
 tracking:=public.get_client_portal_tracking_v2(t,c);detail:=public.get_client_portal_shipment_detail_v2(d);
 if s->>'in_transit'<>'1' or s->>'active_loads'<>'1' or s->>'active_trips'<>'1' then raise exception 'portal_did_not_reflect_started_trip: %',s;end if;
 if jsonb_array_length(u)<>1 or u->0->>'fiscal_document_id'<>d::text or u->0->>'public_status'<>'in_transit' then raise exception 'portal_upcoming_not_operational_or_leaked: %',u;end if;
 if shipments->>'total'<>'1' or shipments->'rows'->0->>'fiscal_document_id'<>d::text then raise exception 'portal_transit_filter_still_uses_fiscal_status';end if;
 if jsonb_array_length(tracking->'items')<>1 or jsonb_array_length(tracking->'items'->0->'documents')<>1 or tracking->'items'->0->'documents'->0->>'fiscal_document_id'<>d::text then raise exception 'portal_cnpj_tracking_missing_or_mixed';end if;
 -- Seed includes a public open occurrence for this exact note. Keep its warning
 -- precedence while the trip itself remains in transit, without financial data.
 if detail->'document'->>'public_status'<>'exception' or detail->'trip'->>'status'<>'in_transit' or detail->'document'->'value' is distinct from 'null'::jsonb then raise exception 'portal_detail_status_or_financial_privacy_failed: status %, trip %, financial permission %',detail->'document'->>'public_status',detail->'trip'->>'status',detail->'permissions'->>'can_view_financial';end if;
 if u->0->'driver_name' is distinct from 'null'::jsonb or u->0->'vehicle_plate' is distinct from 'null'::jsonb or tracking->'items'->0->'driver_name' is distinct from 'null'::jsonb or tracking->'items'->0->'lat' is distinct from 'null'::jsonb then raise exception 'portal_contact_or_tracking_permissions_broadened';end if;
 if public.get_client_portal_summary_v2(t,c) is distinct from s then raise exception 'portal_read_replay_changed_data';end if;
 begin perform public.get_client_portal_summary_v2(t,'40000000-0000-4000-8000-000000000002');raise exception 'foreign_client_accepted';exception when raise_exception then if sqlerrm<>'not_authorized_for_client' then raise;end if;end;
end;$portal$;
reset role;
do $verify$ begin
 if (select status from public.fiscal_documents where id='90000000-0000-4000-8000-000000000001')<>'confirmed' then raise exception 'portal_reader_rewrote_fiscal_status';end if;
 if has_function_privilege('anon','public.get_client_portal_summary_v2(uuid,uuid,date,date)','execute') then raise exception 'portal_anonymous_access';end if;
end;$verify$;
rollback;

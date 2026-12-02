-- Disposable CI seed only. Native execution, tenant isolation, shared-document conservation and stale refresh.
begin;
set local statement_timeout='30s';
do $guard$ begin
 if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then raise exception 'isolated_seed_required';end if;
end;$guard$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
create temporary table finance_operation_fixture(t uuid,a uuid,b uuid,la uuid,lb uuid,r uuid,c uuid,batch uuid);
grant select on finance_operation_fixture to authenticated;
insert into finance_operation_fixture values('20000000-0000-4000-8000-000000000001',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid());
insert into public.loads(id,tenant_id,load_number,status) select la,t,'QA-FIN-A','ready' from finance_operation_fixture union all select lb,t,'QA-FIN-B','ready' from finance_operation_fixture;
insert into public.dispatch_trips(id,tenant_id,load_id,status) select a,t,la,'planned' from finance_operation_fixture union all select b,t,lb,'planned' from finance_operation_fixture;
insert into public.dispatch_trip_loads(tenant_id,dispatch_trip_id,load_id) select t,a,la from finance_operation_fixture;
insert into public.cte_batches(id,tenant_id,grouping_mode,load_ids) select batch,t,1,array[la,lb] from finance_operation_fixture;
insert into public.cte_documents(id,tenant_id,batch_id,cte_number,cte_series,status,load_ids,freight_value) select c,t,batch,'999999996','1','authorized',array[la],1000 from finance_operation_fixture;
insert into public.receivables(id,tenant_id,load_id,cte_document_id,description,amount,status) select r,t,la,c,'QA frete exclusivo',1000,'pending' from finance_operation_fixture;
set local role authenticated;
do $first$ declare f finance_operation_fixture%rowtype;j jsonb;item jsonb;begin
 select * into f from finance_operation_fixture;
 j:=public.get_finance_operations_overview(f.t,1);
 select value into item from jsonb_array_elements(j->'rows') where value->>'id'=f.a::text;
 if item is null or item->>'receivable_cents'<>'100000' or item->>'title_count'<>'1' or item->>'recorded_cost_cents'<>'0' then raise exception 'exclusive_title_double_count_or_missing: %',item;end if;
 if j is distinct from public.get_finance_operations_overview(f.t,1) then raise exception 'read_replay_changed_data';end if;
 begin perform public.get_finance_operations_overview('20000000-0000-4000-8000-000000000002',1);raise exception 'foreign_tenant_exposed';exception when insufficient_privilege then null;end;
 begin perform public.get_finance_operations_overview(f.t,0);raise exception 'invalid_page_accepted';exception when invalid_parameter_value then null;end;
end;$first$;
reset role;
-- A concurrent operational update must be reflected on the next read, with no invented allocation.
update public.cte_documents c set load_ids=array[f.la,f.lb] from finance_operation_fixture f where c.id=f.c;
set local role authenticated;
do $shared$ declare f finance_operation_fixture%rowtype;j jsonb;item jsonb;begin
 select * into f from finance_operation_fixture;j:=public.get_finance_operations_overview(f.t,1);
 for item in select value from jsonb_array_elements(j->'rows') where value->>'id' in(f.a::text,f.b::text) loop
  if item->>'receivable_cents'<>'0' or item->>'shared_title_count'<>'1' then raise exception 'shared_title_duplicated: %',item;end if;
 end loop;
 if (j->'coverage'->>'shared_titles')::integer<1 then raise exception 'shared_title_pending_missing';end if;
 if (select amount from public.receivables where id=f.r)<>1000 then raise exception 'reader_changed_title';end if;
end;$shared$;
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $driver$ begin
 begin perform public.get_finance_operations_overview('20000000-0000-4000-8000-000000000001',1);raise exception 'driver_finance_exposed';exception when insufficient_privilege then null;end;
end;$driver$;
reset role;
do $acl$ begin
 if has_function_privilege('anon','public.get_finance_operations_overview(uuid,integer)','EXECUTE') then raise exception 'anonymous_access_granted';end if;
end;$acl$;
rollback;

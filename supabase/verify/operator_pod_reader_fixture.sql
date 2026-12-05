-- Read-only contract checks inside the seven-user disposable seed.
begin;
set local statement_timeout='30s';
do $guard$ begin
 if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then raise exception 'isolated_seed_required';end if;
end;$guard$;
select set_config('request.jwt.claim.sub',(select user_id::text from public.tenant_memberships where tenant_id='20000000-0000-4000-8000-000000000001' and active and role::text in('owner','admin','operator') order by user_id limit 1),true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'role','authenticated','active_tenant_id','20000000-0000-4000-8000-000000000001')::text,true);
set local role authenticated;
do $reader$ declare tenant constant uuid:='20000000-0000-4000-8000-000000000001';doc uuid;h jsonb;p jsonb;begin
 select fiscal_document_id into strict doc from public.dispatch_stop_documents where dispatch_stop_id='82000000-0000-4000-8000-000000000001' limit 1;
 h:=public.get_operator_pod_history_v1(tenant,doc);
 if not(h?'snapshot_at') or length(h->>'collection_revision')<>64 or h->>'actor_id'<>auth.uid()::text then raise exception 'pod_reader_frontend_contract_missing';end if;
 p:=public.get_operator_pod_history_collections_v1(tenant,doc,2,25,(h->>'snapshot_at')::timestamptz,h->>'collection_revision');
 if p->'totals'<>h->'totals' or p->>'page'<>'2' then raise exception 'pod_reader_paging_changed';end if;
 begin perform public.get_operator_pod_history_v1('20000000-0000-4000-8000-000000000002',doc);raise exception 'pod_reader_cross_tenant_allowed';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.get_operator_pod_history_collections_v1(uuid,uuid,integer,integer,timestamptz,text)','execute') then raise exception 'pod_reader_anonymous_allowed';end if;
end;$reader$;
rollback;

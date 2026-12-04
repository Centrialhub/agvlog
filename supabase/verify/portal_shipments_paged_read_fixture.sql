-- Only the disposable seven-user seed. Never run against operating data.
begin;
do $guard$ begin
 if(select count(*) from auth.users)<>7 or(select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then raise exception 'isolated_seed_required';end if;
end;$guard$;
insert into public.clients(id,tenant_id,company_name,tax_id,active) values
 ('40000000-0000-4000-8000-000000000098','20000000-0000-4000-8000-000000000001','Destinatario sintetico da escala','88888888000188',true),
 ('40000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000001','Remetente sintetico da escala','14998371003134',true);
update public.client_portal_access set active=false where user_id='10000000-0000-4000-8000-000000000004';
insert into public.client_portal_access(tenant_id,user_id,client_id,access_type,active,can_view_financial)
 values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000099','remitter',true,false);
insert into private.portal_cnpj_enrollments(cnpj,tenant_id,client_id,created_by,activated_at,user_id)
 values('14998371003134','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000099','10000000-0000-4000-8000-000000000006',now(),'10000000-0000-4000-8000-000000000004');
insert into public.fiscal_documents(id,tenant_id,client_id,document_type,status,invoice_number,issue_date,remitter_cnpj,value)
 select md5('portal-perf-native-'||n)::uuid,'20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000098','inbound','confirmed','PERF-SCALE-980000'||n,current_date,case when n<=200 then '14998371003134' else '99999999000191' end,125.50 from generate_series(1,4600)n;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
-- Several requests in one fixture block; no production timeout setting is changed.
set local statement_timeout='15s';
do $read$ declare a jsonb;b jsonb;t constant uuid:='20000000-0000-4000-8000-000000000001';c constant uuid:='40000000-0000-4000-8000-000000000099';begin
 a:=public.search_client_portal_shipments_v2(t,c,'PERF-SCALE',null,null,null,null,null,null,null,50,0);
 b:=public.search_client_portal_shipments_v2(t,c,'PERF-SCALE',null,null,null,null,null,null,null,50,50);
 if a->>'total'<>'200' or b->>'total'<>'200' or jsonb_array_length(a->'rows')<>50 or jsonb_array_length(b->'rows')<>50 then raise exception 'paged_scope_or_total_failed';end if;
 if exists(select 1 from jsonb_array_elements(a->'rows')r where r->'value' is distinct from 'null'::jsonb or r->>'remitter_cnpj'<>'14998371003134') then raise exception 'financial_or_other_issuer_leaked';end if;
 if exists(select 1 from jsonb_array_elements(a->'rows')x join jsonb_array_elements(b->'rows')y on x->>'fiscal_document_id'=y->>'fiscal_document_id') then raise exception 'unstable_pagination';end if;
 if public.search_client_portal_shipments_v2(t,c,'PERF-SCALE') is distinct from a then raise exception 'read_replay_changed';end if;
 if(public.search_client_portal_shipments_v2(t,c,'PERF-SCALE',array['delivered'])->>'total')<>'0' then raise exception 'public_status_filter_failed';end if;
end;$read$;
reset role;
update public.client_portal_access set active=false where user_id='10000000-0000-4000-8000-000000000004';
set local role authenticated;
do $denied$ begin
 if(public.search_client_portal_shipments_v2('20000000-0000-4000-8000-000000000001')->>'total')<>'0' then raise exception 'revoked_access_not_applied';end if;
 if(public.search_client_portal_shipments_v2('20000000-0000-4000-8000-000000000002')->>'total')<>'0' then raise exception 'tenant_access_broadened';end if;
end;$denied$;
reset role;
rollback;

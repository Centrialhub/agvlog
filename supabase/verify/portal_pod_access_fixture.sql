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

update public.clients set tax_id='14.998.371/0031-34' where id='40000000-0000-4000-8000-000000000099';
set local role service_role;
do $before$ begin
 begin perform public.log_pod_access_v2('20000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004',true);raise exception 'legacy_failure_not_reproduced';
 exception when raise_exception then if sqlerrm<>'access_denied' then raise;end if;end;
end;$before$;
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $audit$ begin
 if not exists(select 1 from public.get_client_pod_metadata('20000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001')) then raise exception 'canonical_cnpj_scope_missing';end if;
 perform public.log_client_pod_access_v1('20000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001',true,'portal_pod_preview');
 perform public.log_client_pod_access_v1('20000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001',false,'portal_pod_download');
 begin perform public.log_client_pod_access_v1('20000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000001',true);raise exception 'foreign_tenant_accepted';exception when insufficient_privilege then null;end;
 begin perform public.log_client_pod_access_v1('20000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000099',true);raise exception 'foreign_proof_accepted';exception when insufficient_privilege then null;end;
end;$audit$;
reset role;
do $verify$ begin
 if (select count(*) from public.entity_audit_log where entity_id='91000000-0000-4000-8000-000000000001' and actor_user_id='10000000-0000-4000-8000-000000000004' and source in ('portal_pod_preview','portal_pod_download'))<>2 then raise exception 'pod_audit_not_recorded';end if;
 if has_function_privilege('anon','public.log_client_pod_access_v1(uuid,uuid,boolean,text)','execute') or has_function_privilege('service_role','public.log_client_pod_access_v1(uuid,uuid,boolean,text)','execute') then raise exception 'pod_audit_acl_leak';end if;
end;$verify$;
update public.client_portal_access set can_download_documents=false where user_id='10000000-0000-4000-8000-000000000004';
set local role authenticated;
do $revoked$ begin
 begin perform public.log_client_pod_access_v1('20000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001',true);raise exception 'revoked_download_accepted';exception when insufficient_privilege then null;end;
end;$revoked$;
reset role;
rollback;

-- Synthetic, rollback-only fixture on the reviewed disposable CI stack.
begin;
set local statement_timeout='30s';
do $$begin if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then raise exception 'isolated_seed_required';end if;end;$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
do $$
declare t uuid:='20000000-0000-4000-8000-000000000001';l uuid:=gen_random_uuid();l2 uuid:=gen_random_uuid();d uuid:=gen_random_uuid();c uuid:=gen_random_uuid();b uuid:=gen_random_uuid();p jsonb;r jsonb;before_cte jsonb;before_out jsonb;
begin
 insert into loads(id,tenant_id,load_number,status) values(l,t,'QA-FISCAL-DETACH-A','planned'),(l2,t,'QA-FISCAL-DETACH-B','planned');
 insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number) values(d,t,'inbound','confirmed','QA-PLANNED-DETACH');
 p:=jsonb_build_object('tenant_id',t,'load_id',l,'document_ids',jsonb_build_array(d),'request_id',gen_random_uuid(),'action','attach','revision',get_load_document_change_context(t,l,array[d])->>'revision','reason','Synthetic planned attachment','target_stop',jsonb_build_object('mode','unassigned'));
 perform change_load_documents(p);
 insert into fiscal_documents(id,tenant_id,document_type,status,sefaz_status,invoice_number) values(c,t,'outbound','authorized','authorized','QA-CTE-DETACH');
 insert into cte_batches(id,tenant_id,grouping_mode) values(b,t,1);
 insert into cte_documents(id,tenant_id,batch_id,cte_number,cte_series,status,sefaz_status,load_ids,fiscal_document_ids,freight_value)
 values(c,t,b,'999999998','1','authorized','authorized','{}',array[d],10);
 update fiscal_documents set cte_emitted_outbound_id=c,cte_emitted_at=clock_timestamp() where id=d;
 select to_jsonb(x) into before_cte from cte_documents x where id=c;
 select to_jsonb(x) into before_out from fiscal_documents x where id=c;
 p:=jsonb_build_object('tenant_id',t,'load_id',l,'document_ids',jsonb_build_array(d),'request_id',gen_random_uuid(),'action','detach','revision',get_load_document_change_context(t,l,array[d])->>'revision','reason','Synthetic operational detach with fiscal preservation','target_stop',null);
 r:=change_load_documents(p);
 if (select load_id from fiscal_documents where id=d) is not null or (select cte_emitted_outbound_id from fiscal_documents where id=d) is distinct from c then raise exception 'fiscal_detach_failed';end if;
 if change_load_documents(p) is distinct from r then raise exception 'fiscal_detach_not_idempotent';end if;
 p:=jsonb_build_object('tenant_id',t,'load_id',l2,'document_ids',jsonb_build_array(d),'request_id',gen_random_uuid(),'action','attach','revision',get_load_document_change_context(t,l2,array[d])->>'revision','reason','Synthetic attachment in another planned load','target_stop',jsonb_build_object('mode','unassigned'));
 perform change_load_documents(p);
 if (select load_id from fiscal_documents where id=d) is distinct from l2 then raise exception 'fiscal_reattach_failed';end if;
 if (select to_jsonb(x) from cte_documents x where id=c) is distinct from before_cte or (select to_jsonb(x) from fiscal_documents x where id=c) is distinct from before_out then raise exception 'issued_fiscal_data_changed';end if;
 if has_function_privilege('authenticated','private.can_detach_planned_fiscal_document(uuid,uuid,uuid)','execute') then raise exception 'private_classifier_exposed';end if;
end; $$;
rollback;

-- Only the reviewed, disposable CI baseline; rollback leaves no test cargo.
begin;
set local statement_timeout='30s';
do $guard$ begin
 if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then
  raise exception 'isolated_seed_required';end if;
end;$guard$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
create temporary table remanagement_fixture_ids(t uuid,l uuid,l2 uuid,d uuid,c uuid,b uuid,cte_before jsonb,out_before jsonb,batch_before jsonb);
grant all on remanagement_fixture_ids to authenticated;
insert into remanagement_fixture_ids(t,l,l2,d,c,b) values('20000000-0000-4000-8000-000000000001',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid());
insert into public.loads(id,tenant_id,load_number,status)
 select l,t,'QA-CTE-REMANEJO-A','ready' from remanagement_fixture_ids union all select l2,t,'QA-CTE-REMANEJO-B','ready' from remanagement_fixture_ids;
insert into public.fiscal_documents(id,tenant_id,document_type,status,invoice_number,delivery_meta)
 select d,t,'inbound','confirmed','QA-CTE-REMANEJO','{"invoice_products":{"version":1,"items":[{"line":1,"code":"A","description":"Sabonete","quantity":5,"unit":"UN","total":10},{"line":2,"code":"B","description":"Desodorante","quantity":2,"unit":"UN","total":20}]}}'::jsonb from remanagement_fixture_ids;
set local role authenticated;
do $attach$ declare f remanagement_fixture_ids%rowtype;begin
 select * into f from remanagement_fixture_ids;
 perform public.change_load_documents_v2(jsonb_build_object('tenant_id',f.t,'load_id',f.l,'document_ids',jsonb_build_array(f.d),'request_id',gen_random_uuid(),'action','attach',
  'revision',public.get_load_document_change_context(f.t,f.l,array[f.d])->>'revision','reason','QA composição inicial conferida','target_stop',jsonb_build_object('mode','unassigned')));
end;$attach$;
reset role;
insert into public.fiscal_documents(id,tenant_id,document_type,status,sefaz_status,invoice_number,load_id)
 select c,t,'outbound','authorized','authorized','QA-CTE-REMANEJO',l from remanagement_fixture_ids;
insert into public.cte_batches(id,tenant_id,grouping_mode,load_ids) select b,t,1,array[l] from remanagement_fixture_ids;
insert into public.cte_documents(id,tenant_id,batch_id,cte_number,cte_series,status,sefaz_status,load_ids,fiscal_document_ids,freight_value)
 select c,t,b,'999999997','1','authorized','authorized',array[l],array[d],10 from remanagement_fixture_ids;
update public.fiscal_documents d set cte_emitted_outbound_id=f.c,cte_emitted_at=clock_timestamp() from remanagement_fixture_ids f where d.id=f.d;
-- Distinct relation aliases avoid resolving c/d/b to the fixture's UUID columns.
update remanagement_fixture_ids f set cte_before=to_jsonb(catalog),out_before=to_jsonb(outbound),batch_before=to_jsonb(batch)
 from public.cte_documents catalog,public.fiscal_documents outbound,public.cte_batches batch where catalog.id=f.c and outbound.id=f.c and batch.id=f.b;
set local role authenticated;
do $movement$ declare f remanagement_fixture_ids%rowtype;p jsonb;r jsonb;item_ids uuid[];begin
 select * into f from remanagement_fixture_ids;
 if jsonb_typeof(f.cte_before) is distinct from 'object' or jsonb_typeof(f.out_before) is distinct from 'object'
  or jsonb_typeof(f.batch_before) is distinct from 'object' then raise exception 'complete_fiscal_snapshots_required';end if;
 p:=jsonb_build_object('tenant_id',f.t,'load_id',f.l,'document_ids',jsonb_build_array(f.d),'request_id',gen_random_uuid(),'action','detach',
  'revision',public.get_load_document_change_context(f.t,f.l,array[f.d])->>'revision','reason','QA retirada operacional com CT-e preservado','target_stop',null);
 r:=public.change_load_documents_v2(p);
 if public.change_load_documents_v2(p) is distinct from r or (r->>'removed')::int<>2 then raise exception 'cte_detach_or_replay_failed';end if;
 if (select load_id from public.fiscal_documents where id=f.d) is not null then raise exception 'invoice_not_available';end if;
 perform public.change_load_documents_v2(jsonb_build_object('tenant_id',f.t,'load_id',f.l2,'document_ids',jsonb_build_array(f.d),'request_id',gen_random_uuid(),'action','attach',
  'revision',public.get_load_document_change_context(f.t,f.l2,array[f.d])->>'revision','reason','QA inclusão em outra carga pronta','target_stop',jsonb_build_object('mode','unassigned')));
 select array_agg(id order by id) into item_ids from public.load_items where fiscal_document_id=f.d and load_id=f.l2;
 if cardinality(item_ids)<>2 then raise exception 'invoice_products_lost';end if;
 p:=jsonb_build_object('tenant_id',f.t,'source_load_id',f.l2,'target_load_id',f.l,'item_ids',to_jsonb(item_ids),'expected_document_ids',jsonb_build_array(f.d),
  'revision',public.get_load_replanning_context(f.t,f.l2,f.l)->>'revision','request_id',gen_random_uuid(),'reason','QA remanejo direto com CT-e preservado','target_stop',jsonb_build_object('mode','unassigned'));
 r:=public.replan_load_items(p);
 if public.replan_load_items(p) is distinct from r or (r->>'moved')::int<>2 then raise exception 'cte_move_or_replay_failed';end if;
 if (select load_id from public.fiscal_documents where id=f.d) is distinct from f.l then raise exception 'invoice_target_not_preserved';end if;
 if (select cte_emitted_outbound_id from public.fiscal_documents where id=f.d) is distinct from f.c then raise exception 'invoice_cte_link_changed';end if;
 if (select to_jsonb(c) from public.cte_documents c where c.id=f.c) is distinct from f.cte_before then
  raise exception 'cte_catalog_changed keys=%',(select array_agg(a.key) from jsonb_each(f.cte_before) a where a.value is distinct from (select to_jsonb(c)->a.key from public.cte_documents c where c.id=f.c));end if;
 if (select to_jsonb(d) from public.fiscal_documents d where d.id=f.c) is distinct from f.out_before then
  raise exception 'cte_outbound_changed keys=%',(select array_agg(a.key) from jsonb_each(f.out_before) a where a.value is distinct from (select to_jsonb(d)->a.key from public.fiscal_documents d where d.id=f.c));end if;
 if (select to_jsonb(b) from public.cte_batches b where b.id=f.b) is distinct from f.batch_before then raise exception 'cte_batch_changed';end if;
end;$movement$;
reset role;
rollback;

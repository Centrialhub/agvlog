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
alter table remanagement_fixture_ids add column d2 uuid;
update remanagement_fixture_ids set d2=gen_random_uuid();
insert into public.fiscal_documents(id,tenant_id,document_type,status,invoice_number,value,delivery_meta)
 select d2,t,'inbound','confirmed','QA-LIBERAR-SEGUNDA',123,'{"invoice_products":{"version":1,"items":[{"line":1,"code":"C","description":"Produto separado QA","quantity":3,"unit":"UN","total":123}]}}'::jsonb from remanagement_fixture_ids;
set local role authenticated;
do $second$ declare f remanagement_fixture_ids%rowtype;begin
 select * into f from remanagement_fixture_ids;
 perform public.change_load_documents_v2(jsonb_build_object('tenant_id',f.t,'load_id',f.l,'document_ids',jsonb_build_array(f.d2),'request_id',gen_random_uuid(),'action','attach',
 'revision',public.get_load_document_change_context(f.t,f.l,array[f.d2])->>'revision','reason','QA incluir segunda nota','target_stop',jsonb_build_object('mode','unassigned')));
end;$second$;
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
do $release$ declare f remanagement_fixture_ids%rowtype;p jsonb;r jsonb;req uuid:=gen_random_uuid();ver integer;begin
 select * into f from remanagement_fixture_ids;
 select version into ver from public.loads where id=f.l;
 p:=jsonb_build_object('schema_version',1,'tenant_id',f.t,'request_id',req,'action','delete','load_id',f.l,'expected_version',ver,'reason','Carga não saiu: liberar todas as notas para nova roteirização');
 if to_regprocedure('private.release_undeparted_load_notes(uuid,uuid,integer,text)') is null then
  begin perform public.apply_load_aggregate_command(p);raise exception 'legacy_delete_unexpectedly_accepted_notes';
  exception when foreign_key_violation then if SQLERRM not like 'load_delete_has_dependencies:%' then raise;end if;end;
  return;
 end if;
 begin perform public.apply_load_aggregate_command(p||jsonb_build_object('expected_version',ver+999));raise exception 'stale_load_deleted';exception when serialization_failure then null;end;
 begin perform public.apply_load_aggregate_command(p||jsonb_build_object('tenant_id','20000000-0000-4000-8000-000000000002'));raise exception 'foreign_tenant_deleted';exception when insufficient_privilege then null;end;
 begin
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
  perform public.apply_load_aggregate_command(p);
  raise exception 'driver_deleted_operational_load';
 exception when insufficient_privilege then null;end;
 begin
  perform public.apply_load_aggregate_command(jsonb_build_object('schema_version',1,'tenant_id',f.t,'request_id',gen_random_uuid(),'action','delete_many','targets',
   jsonb_build_array(jsonb_build_object('load_id',f.l,'expected_version',ver),jsonb_build_object('load_id',f.l2,'expected_version',999999)),'reason','QA lote com versão desatualizada'));
  raise exception 'partial_bulk_release_accepted';
 exception when serialization_failure then null;end;
 if (select count(*) from public.fiscal_documents where id in(f.d,f.d2) and load_id=f.l)<>2 then raise exception 'bulk_release_did_not_rollback';end if;
 r:=public.apply_load_aggregate_command(p);
 if r->'deleted_load_ids' is distinct from jsonb_build_array(f.l) or r->'ok' is distinct from 'true'::jsonb then raise exception 'release_not_confirmed';end if;
 if public.apply_load_aggregate_command(p)->'replayed' is distinct from 'true'::jsonb then raise exception 'release_replayed_twice';end if;
 if exists(select 1 from public.loads where id=f.l) then raise exception 'archived_load_still_listed';end if;
 if (select count(*) from public.fiscal_documents where id in(f.d,f.d2) and load_id is null and deleted_at is null and status='confirmed')<>2 or not exists(select 1 from public.fiscal_documents where id=f.d and cte_emitted_outbound_id=f.c) then raise exception 'notes_not_available_for_grouping';end if;
 perform public.change_load_documents_v2(jsonb_build_object('tenant_id',f.t,'load_id',f.l2,'document_ids',jsonb_build_array(f.d,f.d2),'request_id',gen_random_uuid(),'action','attach',
  'revision',public.get_load_document_change_context(f.t,f.l2,array[f.d,f.d2])->>'revision','reason','QA recomposição das notas liberadas','target_stop',jsonb_build_object('mode','unassigned')));
 if (select count(*) from public.fiscal_documents where id in(f.d,f.d2) and load_id=f.l2)<>2 then raise exception 'released_note_cannot_be_regrouped';end if;
 if (select to_jsonb(c) from public.cte_documents c where c.id=f.c) is distinct from f.cte_before then raise exception 'cte_history_changed';end if;
 if (select to_jsonb(d) from public.fiscal_documents d where d.id=f.c) is distinct from f.out_before then raise exception 'outbound_fiscal_document_changed';end if;
 if (select to_jsonb(b) from public.cte_batches b where b.id=f.b) is distinct from f.batch_before then raise exception 'fiscal_batch_changed';end if;
end;$release$;
reset role;
-- This internal view is intentionally not granted to application roles. Check
-- its physical effects as the fixture owner after exercising commands as Auth.
do $physical$ declare f remanagement_fixture_ids%rowtype;begin
 if to_regprocedure('private.release_undeparted_load_notes(uuid,uuid,integer,text)') is null then return;end if;
 select * into f from remanagement_fixture_ids;
 if exists(select 1 from public.current_load_items where load_id=f.l) then raise exception 'released_products_still_linked';end if;
 if (select count(*) from public.current_load_items where load_id=f.l2 and fiscal_document_id in(f.d,f.d2))<>3
  or (select sum(quantity) from public.current_load_items where load_id=f.l2 and fiscal_document_id in(f.d,f.d2))<>10 then raise exception 'regrouped_products_missing';end if;
end;$physical$;
rollback;

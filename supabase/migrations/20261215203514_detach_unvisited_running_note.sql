set local lock_timeout='3s';
set local statement_timeout='30s';
do $guard$ begin
 if (select md5(prosrc) from pg_proc where oid='public.change_load_documents(jsonb)'::regprocedure) is distinct from '94832b412474b03fe793a7c67a36b711' then raise exception 'running_detach_source_changed';end if;
 if (select md5(prosrc) from pg_proc where oid='private.lock_running_note_graph_v1(uuid,uuid)'::regprocedure) is distinct from 'c27e8f6e8925f48a736f0914a7eddb66' then raise exception 'running_detach_lock_changed';end if;
 if (select md5(prosrc) from pg_proc where oid='private.assert_running_note_graph_v1(uuid,uuid[])'::regprocedure) is distinct from 'ed102d7f82c8f729813a2b0f6d2b111e' then raise exception 'running_detach_graph_changed';end if;
 if (select md5(prosrc) from pg_proc where oid='public._load_document_change_snapshot(uuid,uuid,uuid[])'::regprocedure) is distinct from 'b20e0400ee7ede7ca8760ff218efc187' then raise exception 'running_detach_snapshot_changed';end if;
end $guard$;

create function private.detach_unvisited_running_note_v1(_tenant uuid,_load uuid,_documents uuid[],_reason text,_revision text)
returns jsonb language plpgsql set search_path='' as $fn$
declare v_graph jsonb;v_before jsonb;v_result jsonb;v_stops uuid[];v_retired uuid[];v_docs uuid[];v_count int;v_removed int;
begin
 if coalesce(cardinality(_documents),0)=0 or cardinality(_documents)<>(select count(distinct id) from unnest(_documents) ids(id))
  or nullif(btrim(_reason),'') is null or length(_reason)>2000 or coalesce(_revision,'')!~'^[0-9a-f]{64}$' then
  raise exception 'invalid_document_change' using errcode='22023';end if;
 lock table public.idempotency_keys in access share mode;
 v_graph:=private.lock_running_note_graph_v1(_tenant,_load);
 select array_agg(id order by id) into v_docs from unnest(_documents) ids(id);
 perform id from public.fiscal_documents where id=any(v_docs) and tenant_id=_tenant order by id for update nowait;
 get diagnostics v_count=row_count;
 if v_count<>cardinality(v_docs) then raise exception 'document_ownership_mismatch' using errcode='23514';end if;
 perform id from public.proof_of_delivery where fiscal_document_id=any(v_docs) order by id for update nowait;
 v_before:=public._load_document_change_snapshot(_tenant,_load,v_docs);
 if encode(sha256(convert_to(v_before::text,'UTF8')),'hex') is distinct from _revision then
  raise exception 'document_change_revision_changed' using errcode='40001';end if;
 if exists(select 1 from public.fiscal_documents f where f.id=any(v_docs) and
  (f.load_id is distinct from _load or f.document_type is distinct from 'inbound' or f.deleted_at is not null
   or f.status is distinct from 'confirmed' or f.nfse_emitted_at is not null or f.current_delivery_attempt_id is not null
   or not exists(select 1 from public.current_load_items i where i.fiscal_document_id=f.id and i.load_id=_load and i.tenant_id=_tenant))) then
  raise exception 'running_detach_requires_review' using errcode='23514';end if;
 select array_agg(distinct d.dispatch_stop_id order by d.dispatch_stop_id) into v_stops
  from public.current_dispatch_stop_documents d where d.fiscal_document_id=any(v_docs) and d.tenant_id=_tenant and d.load_id=_load;
 if v_stops is null or exists(select 1 from public.dispatch_stops s where s.id=any(v_stops) and
  (s.tenant_id is distinct from _tenant or s.status is distinct from 'pending' or s.actual_arrival_at is not null or s.actual_departure_at is not null))
  or exists(select 1 from public.proof_of_delivery where fiscal_document_id=any(v_docs))
  or exists(select 1 from public.delivery_document_outcomes where fiscal_document_id=any(v_docs))
  or exists(select 1 from public.dispatch_events where dispatch_stop_id=any(v_stops))
  or exists(select 1 from public.operational_events where fiscal_document_id=any(v_docs) or dispatch_stop_id=any(v_stops)) then
  raise exception 'running_detach_requires_review' using errcode='23514';end if;
 -- The running trip must retain its load. Last-document removal needs explicit trip administration.
 if not exists(select 1 from public.current_load_items where load_id=_load and
  (fiscal_document_id is null or not(fiscal_document_id=any(v_docs)))) then
  raise exception 'running_detach_last_document_requires_review' using errcode='23514';end if;
 delete from public.current_dispatch_stop_documents where tenant_id=_tenant and load_id=_load and fiscal_document_id=any(v_docs);
 with retired as(update public.dispatch_stops s set status='cancelled',updated_at=clock_timestamp(),
  notes=concat_ws(E'\n',nullif(s.notes,''),'Correção de composição, sem tentativa de entrega: '||_reason)
  where s.id=any(v_stops) and s.tenant_id=_tenant and not exists(select 1 from public.current_dispatch_stop_documents d where d.dispatch_stop_id=s.id)
  returning id)
 select coalesce(array_agg(id order by id),array[]::uuid[]) into v_retired from retired;
 -- Published mirror/totals triggers clear only the operational assignment.
 delete from public.current_load_items where tenant_id=_tenant and load_id=_load and fiscal_document_id=any(v_docs);
 get diagnostics v_removed=row_count;
 if exists(select 1 from public.fiscal_documents where id=any(v_docs) and load_id is not null) then
  raise exception 'composition_document_mismatch' using errcode='23514';end if;
 perform private.assert_running_note_graph_v1(_tenant,array[_load]);
 v_result:=jsonb_build_object('action','detach','load_id',_load,'document_ids',v_docs,'document_count',cardinality(v_docs),
  'updated',0,'removed',v_removed,'added',0,'load_removed',false,'target_stop_id',null,
  'retired_stop_ids',v_retired,'cancelled_trip_ids',array[]::uuid[],'totals_recalculated',true);
 perform public._log_entity_audit(_tenant,'load',_load,'remove_documents',v_before,
  jsonb_build_object('result',v_result,'reason',_reason,'correction_kind','wrong_load_unvisited'),'document_composition');
 return v_result;
exception when lock_not_available then raise exception 'composition_concurrent_change' using errcode='40001';
end;$fn$;
revoke all on function private.detach_unvisited_running_note_v1(uuid,uuid,uuid[],text,text) from public,anon,authenticated,service_role;

do $patch$
declare v_source text;v_anchor text:=E' if _payload->>''action''=''attach'' and exists(select 1 from public.loads where id=v_load and tenant_id=v_tenant and status in(''in_transit'',''partial_delivery'')) then';
begin
 select pg_get_functiondef('public.change_load_documents(jsonb)'::regprocedure) into v_source;
 if (length(v_source)-length(replace(v_source,v_anchor,'')))/length(v_anchor)<>1 then raise exception 'running_detach_wrapper_anchor_changed';end if;
 execute replace(v_source,v_anchor,E' if _payload->>''action''=''detach'' and exists(select 1 from public.loads where id=v_load and tenant_id=v_tenant and status in(''in_transit'',''partial_delivery'')) then\n  v_result:=private.detach_unvisited_running_note_v1(v_tenant,v_load,v_docs,_payload->>''reason'',_payload->>''revision'')||jsonb_build_object(''request_id'',v_request);\n elsif'||substr(v_anchor,4));
end;$patch$;

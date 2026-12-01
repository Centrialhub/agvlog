-- Operational detach of an unstarted planned load preserves every issued fiscal record.
create function private.can_detach_planned_fiscal_document(_tenant uuid,_load uuid,_document uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.fiscal_documents d
  join public.loads l on l.id=d.load_id and l.tenant_id=d.tenant_id
  join public.fiscal_documents issued on issued.id=d.cte_emitted_outbound_id and issued.tenant_id=d.tenant_id
  join public.cte_documents c on c.id=issued.id and c.tenant_id=d.tenant_id
  where d.id=_document and d.tenant_id=_tenant and l.id=_load
   and l.status='planned' and l.trip_id is null and d.status='confirmed' and d.deleted_at is null
   and d.current_delivery_attempt_id is null and d.nfse_emitted_at is null
   and issued.document_type='outbound' and issued.load_id is null
   and issued.status in('authorized','issued') and c.status in('authorized','issued')
   and coalesce(cardinality(c.load_ids),0)=0 and d.id=any(c.fiscal_document_ids))
$$;
revoke all on function private.can_detach_planned_fiscal_document(uuid,uuid,uuid) from public,anon,authenticated,service_role;

do $patch$
declare v_oid oid;v_source text;v_definition text;v_new text;
 v_flags constant text:='cte_emitted_at is not null or cte_emitted_outbound_id is not null or nfse_emitted_at is not null';
 v_snapshot constant text:='v_before:=public._load_document_change_snapshot(_tenant_id,_load_id,v_docs);';
begin
 v_oid:='public._change_load_documents(uuid,uuid,uuid[],text,jsonb,text,text)'::regprocedure;
 select prosrc,pg_get_functiondef(oid) into v_source,v_definition from pg_proc where oid=v_oid and not prosecdef;
 if v_source is null or position(v_flags in v_source)=0 or position(v_snapshot in v_source)=0
  or position('replanning_has_delivery_evidence' in v_source)=0 or position('document_change_revision_changed' in v_source)=0 then
  raise exception 'planned_fiscal_detach_guard_drift';end if;
 if (length(v_source)-length(replace(v_source,v_flags,'')))/length(v_flags)<>1 then raise exception 'planned_fiscal_detach_ambiguous_guard';end if;
 v_new:=replace(v_source,v_flags,'('||v_flags||') and not (_action=''detach'' and private.can_detach_planned_fiscal_document(_tenant_id,_load_id,id))');
 v_new:=replace(v_new,v_snapshot,$locks$
 -- Lock the fiscal rows in the same transaction; preserve their values and identity.
 perform issued.id from public.fiscal_documents source_doc join public.fiscal_documents issued
  on issued.id=source_doc.cte_emitted_outbound_id and issued.tenant_id=_tenant_id
  where source_doc.id=any(v_docs) and source_doc.tenant_id=_tenant_id order by issued.id for update of issued nowait;
 perform c.id from public.cte_documents c where c.tenant_id=_tenant_id
  and c.id in(select cte_emitted_outbound_id from public.fiscal_documents where id=any(v_docs) and tenant_id=_tenant_id)
  order by c.id for update nowait;
 v_before:=public._load_document_change_snapshot(_tenant_id,_load_id,v_docs);$locks$);
 execute replace(v_definition,v_source,v_new);
 v_oid:='public._load_document_change_snapshot(uuid,uuid,uuid[])'::regprocedure;
 select prosrc,pg_get_functiondef(oid) into v_source,v_definition from pg_proc where oid=v_oid and not prosecdef;
 v_new:=regexp_replace(v_source,E'current_delivery_attempt_id([[:space:]]+from public\\.fiscal_documents)',
  E'current_delivery_attempt_id,private.can_detach_planned_fiscal_document(_tenant_id,_load_id,id) as can_detach_preserving_fiscal\\1','i');
 if v_source is null or v_new is not distinct from v_source then raise exception 'planned_fiscal_detach_snapshot_drift';end if;
 execute replace(v_definition,v_source,v_new);
end;
$patch$;

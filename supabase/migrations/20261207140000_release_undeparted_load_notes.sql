-- Operational exclusion: release inbound notes atomically, retain fiscal and audit history.
create function private.release_undeparted_load_notes(_tenant uuid,_load uuid,_version integer,_reason text)
returns void language plpgsql security definer set search_path='' as $fn$
declare l public.loads%rowtype;docs uuid[];trips uuid[];archived timestamptz;
begin
 if auth.uid() is null or not coalesce(public.is_tenant_operator_or_admin(_tenant),false) then raise exception 'not_authorized' using errcode='42501';end if;
 select * into strict l from public.loads where id=_load and tenant_id=_tenant for update nowait;
 if l.version<>_version then raise exception 'load_revision_conflict' using errcode='40001';end if;
 if l.operational_archived_at is not null or l.status not in('planned','assembling','ready','loading','loaded','divergent')
  or l.gate_departure_at is not null then raise exception 'load_release_departed' using errcode='55000';end if;
 select coalesce(array_agg(distinct id order by id),array[]::uuid[]) into trips from(
  select l.trip_id id union select dispatch_trip_id from public.dispatch_trip_loads where load_id=_load
  union select id from public.dispatch_trips where load_id=_load and status<>'cancelled'
 ) q where id is not null;
 perform id from public.dispatch_trips where id=any(trips) order by id for update nowait;
 perform dispatch_trip_id from public.trip_cargo_controls where dispatch_trip_id=any(trips) order by dispatch_trip_id for update nowait;
 if exists(select 1 from public.dispatch_trips where id=any(trips) and
  (tenant_id is distinct from _tenant or actual_start_at is not null or actual_end_at is not null or status is distinct from 'planned'))
  or exists(select 1 from public.trip_cargo_controls where dispatch_trip_id=any(trips) and departed_at is not null)
  or exists(select 1 from public.dispatch_stops where dispatch_trip_id=any(trips) and (actual_arrival_at is not null or actual_departure_at is not null))
 then raise exception 'load_release_departed' using errcode='55000';end if;
 if l.receivable_id is not null or l.client_invoice_id is not null or l.doccob_export_id is not null or l.closing_report_id is not null
  or exists(select 1 from public.load_payments where load_id=_load)
  or exists(select 1 from public.driver_settlement_loads where load_id=_load)
  or exists(select 1 from public.closing_report_items where load_id=_load)
  or exists(select 1 from public.load_unloading_charges where load_id=_load)
  or exists(select 1 from public.payables where load_id=_load)
  or exists(select 1 from public.receivables where load_id=_load)
 then raise exception 'load_release_financial_review' using errcode='55000';end if;
 if exists(select 1 from public.current_load_items where load_id=_load and fiscal_document_id is null) then
  raise exception 'load_release_manual_cargo' using errcode='55000';end if;
 select array_agg(id order by id) into docs from public.fiscal_documents
  where tenant_id=_tenant and load_id=_load and document_type='inbound' and deleted_at is null and status<>'deleted';
 if coalesce(cardinality(docs),0)=0 then raise exception 'load_release_no_inbound_documents' using errcode='55000';end if;
 insert into private.operational_load_archives(tenant_id,load_id,expected_version,reason,before_snapshot)
 values(_tenant,_load,_version,'Liberação para nova roteirização: '||btrim(_reason),
  jsonb_build_object('load',to_jsonb(l),'actor_id',auth.uid(),'transaction_id',pg_current_xact_id()::text,
   'document_ids',to_jsonb(docs),'source','apply_load_aggregate_command'))
 returning archived_at into archived;
 if coalesce(l.on_hold,false) then
  update public.loads set on_hold=false,hold_reason=null,held_at=null,held_by=null where id=_load;
 end if;
 perform public._change_load_documents(_tenant,_load,docs,'detach',null,_reason,null);
 if exists(select 1 from public.current_load_items where load_id=_load)
  or exists(select 1 from public.fiscal_documents where id=any(docs) and load_id is not null) then
  raise exception 'load_release_incomplete' using errcode='40001';end if;
 update public.loads set status='cancelled',trip_id=null,operational_archived_at=archived,updated_at=clock_timestamp()
  where id=_load and tenant_id=_tenant;
end;$fn$;
revoke all on function private.release_undeparted_load_notes(uuid,uuid,integer,text) from public,anon,authenticated,service_role;

do $patch$
declare def text;body text;next text;
begin
 select pg_get_functiondef('public.delete_load_if_empty(uuid)'::regprocedure),prosrc into def,body
 from pg_proc where oid='public.delete_load_if_empty(uuid)'::regprocedure;
 next:=replace(body,'  if v_load_id is null then return;end if;',$cleanup$
  if v_load_id is null then return;end if;
  -- A private immutable archive row is the authority for this cleanup exception.
  if exists(select 1 from private.operational_load_archives where load_id=v_load_id) then
   if not exists(select 1 from public.current_load_items where load_id=v_load_id)
    and not exists(select 1 from public.fiscal_documents where load_id=v_load_id and document_type='inbound' and deleted_at is null)
    and not exists(select 1 from public.dispatch_trip_loads where load_id=v_load_id) then
    update public.loads set trip_id=null where id=v_load_id and trip_id is not null and operational_archived_at is null;
   end if;
   return;
  end if;$cleanup$);
 if next=body then raise exception 'load_release_cleanup_source_changed';end if;
 execute replace(def,body,next);
 select pg_get_functiondef('public.apply_load_aggregate_command(jsonb)'::regprocedure),prosrc into def,body
 from pg_proc where oid='public.apply_load_aggregate_command(jsonb)'::regprocedure;
 next:=replace(replace(body,E'\r\n',E'\n'),$old$
      if v_row.status not in ('planned', 'assembling', 'ready')$old$,$new$
      if exists(select 1 from public.fiscal_documents where load_id=v_row.id and document_type='inbound' and deleted_at is null) then
        perform private.release_undeparted_load_notes(v_tenant_id,v_row.id,v_row.version,v_reason);
        continue;
      end if;
      if v_row.status not in ('planned', 'assembling', 'ready')$new$);
 if position('perform private.release_undeparted_load_notes' in next)=0 then raise exception 'load_release_command_source_changed';end if;
 next:=replace(next,$old$delete from public.loads l
     where l.tenant_id = v_tenant_id and l.id = any(v_load_ids);$old$,$new$delete from public.loads l
     where l.tenant_id = v_tenant_id and l.id = any(v_load_ids) and l.operational_archived_at is null;$new$);
 if position('and l.operational_archived_at is null;' in next)=0 then raise exception 'load_release_delete_source_changed';end if;
 execute replace(def,body,next);
end;$patch$;


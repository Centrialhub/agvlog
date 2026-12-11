set local lock_timeout='3s';
set local statement_timeout='30s';

create table private.driver_redelivery_approvals (
 event_id uuid primary key references public.operational_events(id),
 tenant_id uuid not null references public.tenants(id),
 actor_id uuid not null,request_id uuid not null,payload_hash text not null,
 result jsonb not null,created_at timestamptz not null default clock_timestamp()
);
alter table private.driver_redelivery_approvals enable row level security;
revoke all on private.driver_redelivery_approvals from public,anon,authenticated,service_role;

create function public.get_driver_redelivery_approval_context_v1(_tenant_id uuid,_event_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare e public.operational_events%rowtype;f public.fiscal_documents%rowtype;n jsonb;r jsonb;
 mode text;blocked text;h uuid;v_revision text;
begin
 if auth.uid() is null or not coalesce(private.is_request_tenant_member(_tenant_id),false)
  or not exists(select 1 from public.tenant_memberships where tenant_id=_tenant_id and user_id=auth.uid() and active and role::text in('owner','admin')) then
  raise exception 'not_authorized' using errcode='42501';end if;
 select * into e from public.operational_events where id=_event_id and tenant_id=_tenant_id;
 if not found or e.report_details->>'event_subtype' is distinct from 'solicitar_reentrega' or e.payload->>'source' is distinct from 'driver_app'
  or e.fiscal_document_id is null then raise exception 'redelivery_request_not_found' using errcode='23514';end if;
 select result into r from private.driver_redelivery_approvals where event_id=e.id and tenant_id=_tenant_id;
 if found then return jsonb_build_object('tenant_id',_tenant_id,'actor_id',auth.uid(),'event_id',e.id,'approved',true,'result',r);end if;
 select * into f from public.fiscal_documents where id=e.fiscal_document_id and tenant_id=_tenant_id and document_type='inbound' and deleted_at is null;
 if not found then raise exception 'redelivery_document_not_found' using errcode='23514';end if;
 if e.resolved_at is not null then blocked:='request_already_resolved';
 elsif f.load_id is distinct from e.load_id or f.load_id is null or not exists(select 1 from public.current_dispatch_stop_documents
   where tenant_id=_tenant_id and fiscal_document_id=f.id and dispatch_stop_id=e.dispatch_stop_id and load_id=f.load_id) then blocked:='redelivery_allocation_changed';
 else
  select id into h from public.active_delivery_document_outcomes where tenant_id=_tenant_id and fiscal_document_id=f.id order by recorded_at desc,id desc limit 1;
  if h is not null then
   n:=public.get_redelivery_context(_tenant_id,f.id);mode:='balance';
   if not coalesce((n->>'can_request')::boolean,false) then blocked:=n->>'blocking_reason';end if;
  else
   mode:='whole_document';
   if f.nfse_emitted_at is not null or f.cte_emitted_at is not null or f.cte_emitted_outbound_id is not null then blocked:='redelivery_requires_fiscal_review';
   else n:=public.get_operation_document_context(_tenant_id,f.load_id,f.id);end if;
  end if;
 end if;
 v_revision:=encode(sha256(convert_to(jsonb_build_object('event',to_jsonb(e),'document',to_jsonb(f),'native',n)::text,'UTF8')),'hex');
 return jsonb_build_object('tenant_id',_tenant_id,'actor_id',auth.uid(),'event_id',e.id,'approved',false,
  'document_id',f.id,'invoice_number',f.invoice_number,'load_id',f.load_id,'trip_id',e.dispatch_trip_id,'stop_id',e.dispatch_stop_id,
  'mode',mode,'can_approve',blocked is null,'blocking_reason',blocked,'revision',v_revision,'native_revision',n->>'revision',
  'items',case when mode='balance' then n#>'{remainder,items}' else coalesce((select jsonb_agg(to_jsonb(i)||jsonb_build_object('remaining_quantity',i.quantity) order by i.id)
    from public.current_load_items i where i.fiscal_document_id=f.id and i.tenant_id=_tenant_id),'[]'::jsonb) end);
end;$fn$;
revoke all on function public.get_driver_redelivery_approval_context_v1(uuid,uuid) from public,anon,service_role;
grant execute on function public.get_driver_redelivery_approval_context_v1(uuid,uuid) to authenticated;

create function public.approve_driver_redelivery_v1(_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare t uuid;v_event uuid;request uuid;reason text;c jsonb;r jsonb;native jsonb;v_hash text;n jsonb;v_trip uuid;
 previous private.driver_redelivery_approvals%rowtype;doc uuid;source_load uuid;
begin
 if jsonb_typeof(_payload) is distinct from 'object' or octet_length(_payload::text)>131072
  or exists(select 1 from jsonb_object_keys(_payload) k where k not in('tenant_id','event_id','request_id','revision','reason','items','confirmed_not_delivered')) then
  raise exception 'invalid_redelivery_approval' using errcode='22023';end if;
 t:=(_payload->>'tenant_id')::uuid;v_event:=(_payload->>'event_id')::uuid;request:=(_payload->>'request_id')::uuid;reason:=btrim(_payload->>'reason');
 if auth.uid() is null or not coalesce(private.is_request_tenant_member(t),false)
  or not exists(select 1 from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active and role::text in('owner','admin')) then
  raise exception 'not_authorized' using errcode='42501';end if;
 if t is null or v_event is null or request is null or _payload->'confirmed_not_delivered' is distinct from 'true'::jsonb or length(coalesce(reason,'')) not between 5 and 2000
  or coalesce(_payload->>'revision','')!~'^[a-f0-9]{64}$' or jsonb_typeof(_payload->'items') is distinct from 'array' then
  raise exception 'invalid_redelivery_approval' using errcode='22023';end if;
 v_hash:=encode(sha256(convert_to((_payload-'request_id')::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtext('approve_driver_redelivery'),hashtext(t::text||':'||v_event::text));
 perform tenant_id from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active and role::text in('owner','admin') for share nowait;
 if not found then raise exception 'not_authorized' using errcode='42501';end if;
 select * into previous from private.driver_redelivery_approvals a where a.event_id=v_event and a.tenant_id=t;
 if found then
  if previous.request_id is distinct from request or previous.actor_id is distinct from auth.uid() or previous.payload_hash is distinct from v_hash then
   raise exception 'redelivery_request_already_approved' using errcode='40001';end if;
  return previous.result;
 end if;
 perform id from public.operational_events where id=v_event and tenant_id=t for update nowait;
 select dispatch_trip_id into v_trip from public.operational_events where id=v_event and tenant_id=t;
 if v_trip is not null then perform public._lock_delivery_trip_graph(t,v_trip);end if;
 c:=public.get_driver_redelivery_approval_context_v1(t,v_event);
 if c->>'revision' is distinct from _payload->>'revision' then raise exception 'redelivery_context_changed' using errcode='40001';end if;
 if not coalesce((c->>'can_approve')::boolean,false) then raise exception '%',coalesce(c->>'blocking_reason','redelivery_approval_blocked') using errcode='23514';end if;
 doc:=(c->>'document_id')::uuid;source_load:=(c->>'load_id')::uuid;
 -- Resolve the request in the same transaction; a failed release rolls this back.
 update public.operational_events set resolved_at=clock_timestamp(),resolution='Reentrega autorizada. Nota liberada para nova carga. '||reason,
  report_details=coalesce(report_details,'{}'::jsonb)||jsonb_build_object('approval_granted',true,'approval_actor_id',auth.uid(),'approval_request_id',request)
  where id=v_event and tenant_id=t;
 if c->>'mode'='whole_document' then
  -- Explicit human attestation, not a simulated driver delivery or a retroactive arrival.
  n:=public.get_operation_document_context(t,source_load,doc);
  perform public.record_operation_document_outcome(jsonb_build_object('tenant_id',t,'load_id',source_load,'document_id',doc,
   'stop_id',c->>'stop_id','request_id',request,'revision',n->>'revision','outcome','not_delivered',
   'reason',reason,'receiver_name','',
   'occurred_at',clock_timestamp()));
 end if;
 n:=public.get_redelivery_context(t,doc);
 native:=public.request_document_redelivery(jsonb_build_object('tenant_id',t,'document_id',doc,'request_id',request,
   'reason',reason,'revision',n->>'revision','items',_payload->'items'));
 if not exists(select 1 from public.fiscal_documents where id=doc and tenant_id=t and load_id is null and status='confirmed') then
  raise exception 'redelivery_release_not_confirmed' using errcode='23514';end if;
 r:=jsonb_build_object('tenant_id',t,'actor_id',auth.uid(),'event_id',v_event,'request_id',request,'document_id',doc,
  'source_load_id',source_load,'status','approved','available_for_planning',true,'load_id',null,'native_result',native);
 insert into private.driver_redelivery_approvals(event_id,tenant_id,actor_id,request_id,payload_hash,result)
  values(v_event,t,auth.uid(),request,v_hash,r);
 perform public._log_entity_audit(t,'operational_event',v_event,'approve_redelivery_request',c,r,'approve_driver_redelivery_v1');
 return r;
exception when lock_not_available then raise exception 'redelivery_concurrent_change' using errcode='40001';
end;$fn$;
revoke all on function public.approve_driver_redelivery_v1(jsonb) from public,anon,service_role;
grant execute on function public.approve_driver_redelivery_v1(jsonb) to authenticated;

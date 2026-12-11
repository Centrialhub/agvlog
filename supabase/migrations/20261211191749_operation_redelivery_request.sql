set local lock_timeout='3s';
set local statement_timeout='30s';
create table private.operation_redelivery_requests (
 tenant_id uuid not null references public.tenants(id),request_id uuid not null,actor_id uuid not null,
 payload_hash text not null,result jsonb not null,created_at timestamptz not null default clock_timestamp(),primary key(tenant_id,request_id)
);
alter table private.operation_redelivery_requests enable row level security;
revoke all on private.operation_redelivery_requests from public,anon,authenticated,service_role;
create function public.request_operation_redelivery_v1(_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare t uuid;doc uuid;l uuid;req uuid;why text;c jsonb;h text;r jsonb;ev uuid;st uuid;tr uuid;
 previous private.operation_redelivery_requests%rowtype;f public.fiscal_documents%rowtype;trip public.dispatch_trips%rowtype;
begin
 if jsonb_typeof(_payload) is distinct from 'object' or octet_length(_payload::text)>8192
  or exists(select 1 from jsonb_object_keys(_payload) k where k not in('tenant_id','document_id','load_id','request_id','revision','reason')) then
  raise exception 'invalid_operation_redelivery' using errcode='22023';end if;
 t:=(_payload->>'tenant_id')::uuid;doc:=(_payload->>'document_id')::uuid;l:=(_payload->>'load_id')::uuid;
 req:=(_payload->>'request_id')::uuid;why:=btrim(_payload->>'reason');
 if auth.uid() is null or not coalesce(private.is_request_tenant_member(t),false) then raise exception 'not_authorized' using errcode='42501';end if;
 perform tenant_id from public.tenant_memberships where tenant_id=t and user_id=auth.uid() and active and role::text in('owner','admin','operator') for share nowait;
 if not found then raise exception 'not_authorized' using errcode='42501';end if;
 if t is null or doc is null or l is null or req is null or length(coalesce(why,'')) not between 5 and 2000
  or coalesce(_payload->>'revision','')!~'^[a-f0-9]{64}$' then raise exception 'invalid_operation_redelivery' using errcode='22023';end if;
 h:=encode(sha256(convert_to(_payload::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtext('operation_redelivery_request'),hashtext(t::text||':'||doc::text));
 select * into previous from private.operation_redelivery_requests where tenant_id=t and request_id=req;
 if found then
  if previous.actor_id is distinct from auth.uid() or previous.payload_hash is distinct from h then raise exception 'request_key_mismatch' using errcode='23514';end if;
  return previous.result;
 end if;
 select trip_id into tr from public.loads where tenant_id=t and id=l;
 if tr is not null then perform public._lock_delivery_trip_graph(t,tr);end if;
 c:=public.get_redelivery_context(t,doc);
 if c->>'revision' is distinct from _payload->>'revision' or c->>'load_id' is distinct from l::text then raise exception 'redelivery_context_changed' using errcode='40001';end if;
 if c->>'blocking_reason' is distinct from 'redelivery_requires_recorded_outcome' then raise exception 'redelivery_context_changed' using errcode='40001';end if;
 select sd.dispatch_stop_id into st from public.current_dispatch_stop_documents sd join public.dispatch_stops ds on ds.id=sd.dispatch_stop_id and ds.tenant_id=sd.tenant_id where sd.tenant_id=t and sd.fiscal_document_id=doc and sd.load_id=l and ds.dispatch_trip_id=tr;
 if (select count(*) from public.current_dispatch_stop_documents sd join public.dispatch_stops ds on ds.id=sd.dispatch_stop_id and ds.tenant_id=sd.tenant_id where sd.tenant_id=t and sd.fiscal_document_id=doc and sd.load_id=l and ds.dispatch_trip_id=tr)<>1 then raise exception 'redelivery_allocation_changed' using errcode='23514';end if;
 if st is null or tr is null or not exists(select 1 from public.current_dispatch_stop_documents where tenant_id=t and fiscal_document_id=doc and dispatch_stop_id=st and load_id=l) then
  raise exception 'redelivery_allocation_changed' using errcode='23514';end if;
 select * into f from public.fiscal_documents where tenant_id=t and id=doc and load_id=l and deleted_at is null for update nowait;
 if not found then raise exception 'redelivery_allocation_changed' using errcode='23514';end if;
 select * into trip from public.dispatch_trips where tenant_id=t and id=tr;
 select id into ev from public.operational_events where tenant_id=t and fiscal_document_id=doc and load_id=l and dispatch_stop_id=st
  and report_details->>'event_subtype'='solicitar_reentrega' and payload->>'source' in('driver_app','operation') and resolved_at is null order by created_at,id limit 1;
 if ev is null then
  insert into public.operational_events(tenant_id,client_id,load_id,vehicle_id,driver_id,dispatch_trip_id,dispatch_stop_id,fiscal_document_id,
   event_type,severity,description,visible_to_client,client_action_required,public_status,payload,created_by,report_details)
  values(t,f.client_id,l,trip.vehicle_id,trip.driver_id,tr,st,doc,'outros','medium',why,false,false,'open',
   jsonb_build_object('source','operation','approval_granted',false,'request_id',req),auth.uid(),
   jsonb_build_object('event_subtype','solicitar_reentrega','event_label','REENTREGA SOLICITADA PELA OPERAÇÃO','label','REENTREGA SOLICITADA PELA OPERAÇÃO','target_document_id',doc,'notes',why)) returning id into ev;
  perform public._log_entity_audit(t,'operational_event',ev,'request_redelivery',null,jsonb_build_object('document_id',doc,'load_id',l,'reason',why),'request_operation_redelivery_v1');
 end if;
 r:=jsonb_build_object('tenant_id',t,'actor_id',auth.uid(),'document_id',doc,'load_id',l,'request_id',req,'event_id',ev,'status','requested');
 insert into private.operation_redelivery_requests(tenant_id,request_id,actor_id,payload_hash,result) values(t,req,auth.uid(),h,r);
 return r;
exception when lock_not_available then raise exception 'redelivery_concurrent_change' using errcode='40001';
end;$fn$;
revoke all on function public.request_operation_redelivery_v1(jsonb) from public,anon,service_role;
grant execute on function public.request_operation_redelivery_v1(jsonb) to authenticated;
do $patch$
declare old text;replacement text;
begin
 old:=pg_get_functiondef('public.get_driver_redelivery_approval_context_v1(uuid,uuid)'::regprocedure);
 if md5(replace(old,E'\r\n',E'\n'))<>'d31292e9ca408afb374be0823c052738' then raise exception 'approval_context_baseline_changed';end if;
 replacement:=replace(old,$from$e.payload->>'source' is distinct from 'driver_app'$from$,
  $to$(e.payload->>'source' is null or e.payload->>'source' not in('driver_app','operation'))$to$);
 if replacement=old then raise exception 'approval_context_patch_missing';end if;
 execute replacement;
end;$patch$;
create index operational_events_operation_redelivery_alerts_idx on public.operational_events(tenant_id,created_at desc,id desc)
 where resolved_at is null and payload->>'source'='operation' and report_details->>'event_subtype'='solicitar_reentrega' and event_type<>'delivered';

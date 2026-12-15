-- Operator edits are revisions of the report, never a replacement for an audited delivery outcome.
create schema if not exists private;
create table private.operational_event_amendments (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null, event_id uuid not null,
 actor_id uuid not null, request_id uuid not null, payload_hash text not null,
 reason text not null, before_event jsonb not null, after_event jsonb not null,
 response jsonb not null, created_at timestamptz not null default clock_timestamp(),
 unique(tenant_id,actor_id,request_id)
);
alter table private.operational_event_amendments enable row level security;
revoke all on private.operational_event_amendments from public,anon,authenticated,service_role;
create index operational_event_amendments_history on private.operational_event_amendments(tenant_id,event_id,created_at desc);

create function public.get_operator_event_edit_context_v1(_tenant_id uuid,_event_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare e public.operational_events%rowtype; protected boolean; docs jsonb; history jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.tenant_memberships where tenant_id=_tenant_id and user_id=auth.uid() and active and role::text in('owner','admin','operator')) then
  raise exception 'operational_event_not_authorized' using errcode='42501';end if;
 select * into e from public.operational_events where tenant_id=_tenant_id and id=_event_id;
 if not found then raise exception 'operational_event_not_found' using errcode='23514';end if;
 protected:=e.event_type in('delivered','entregue','delivery_completed','partial_delivery','devolucao_parcial','returned','return','devolucao_total','refused','cliente_recusou','failed','not_delivered','delivery_failed','solicitar_reentrega')
  or coalesce(e.report_details->>'event_subtype','')<>''
  or exists(select 1 from public.delivery_document_outcomes where tenant_id=_tenant_id and event_id=e.id);
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'invoice_number',d.invoice_number) order by d.invoice_number,d.id),'[]') into docs
 from public.fiscal_documents d where d.tenant_id=_tenant_id and (
  d.id=e.fiscal_document_id or (e.fiscal_document_id is null and e.load_id is not null and d.load_id=e.load_id and (e.client_id is null or d.client_id=e.client_id)));
 select coalesce(jsonb_agg(h.value order by h.created_at desc),'[]') into history from (
  select a.created_at,jsonb_build_object('id',a.id,'actor_id',a.actor_id,'reason',a.reason,'created_at',a.created_at,
   'previous_description',a.before_event->'description','previous_type',a.before_event->'event_type') value
  from private.operational_event_amendments a where a.tenant_id=_tenant_id and a.event_id=_event_id order by a.created_at desc limit 20) h;
 return jsonb_build_object('version',1,'tenant_id',_tenant_id,'actor_id',auth.uid(),'event_id',_event_id,
  'event',to_jsonb(e),'revision',encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex'),
  'can_change_type',not protected,'documents',docs,'history',history);
end;$fn$;
revoke all on function public.get_operator_event_edit_context_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_operator_event_edit_context_v1(uuid,uuid) to authenticated;

create function public.amend_operator_event_v1(_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare tenant uuid;actor uuid:=auth.uid();request uuid;event uuid;before_row public.operational_events%rowtype;
 after_row public.operational_events%rowtype;previous private.operational_event_amendments%rowtype;
 context jsonb;hash text;response jsonb;amendment uuid:=gen_random_uuid();kind text;v_description text;v_severity text;reason text;
begin
 if jsonb_typeof(_payload) is distinct from 'object' or (_payload->>'version') is distinct from '1'
  or (select count(*) from jsonb_object_keys(_payload))<>10
  or not (_payload ?& array['version','tenant_id','actor_id','request_id','event_id','revision','event_type','severity','description','reason']) then
  raise exception 'invalid_payload' using errcode='22023';end if;
 tenant:=(_payload->>'tenant_id')::uuid;request:=(_payload->>'request_id')::uuid;event:=(_payload->>'event_id')::uuid;
 if actor is null or (_payload->>'actor_id')::uuid is distinct from actor or tenant is null or request is null or event is null then
  raise exception 'operational_event_not_authorized' using errcode='42501';end if;
 perform 1 from public.tenant_memberships where tenant_id=tenant and user_id=actor and active and role::text in('owner','admin','operator') for share nowait;
 if not found then raise exception 'operational_event_not_authorized' using errcode='42501';end if;
 kind:=_payload->>'event_type';v_severity:=_payload->>'severity';v_description:=btrim(_payload->>'description');reason:=btrim(_payload->>'reason');
 if kind is null or kind !~ '^[a-z][a-z0-9_]{1,63}$' or v_severity is null or v_severity not in('low','medium','high','critical')
  or v_description is null or length(v_description) not between 5 and 4000 or reason is null or length(reason) not between 5 and 2000
  or coalesce(_payload->>'revision','') !~ '^[a-f0-9]{64}$' then raise exception 'invalid_payload' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtext('operator-event-amendment'),hashtext(tenant::text||':'||actor::text||':'||request::text));
 hash:=encode(sha256(convert_to(_payload::text,'UTF8')),'hex');
 select * into previous from private.operational_event_amendments where tenant_id=tenant and actor_id=actor and request_id=request;
 if found then
  if previous.payload_hash<>hash then raise exception 'request_key_mismatch' using errcode='23514';end if;
  return previous.response;
 end if;
 select * into before_row from public.operational_events where tenant_id=tenant and id=event for update nowait;
 if not found then raise exception 'operational_event_not_found' using errcode='23514';end if;
 context:=public.get_operator_event_edit_context_v1(tenant,event);
 if context->>'revision' is distinct from _payload->>'revision' then raise exception 'operational_event_context_changed' using errcode='40001';end if;
 if kind<>before_row.event_type and (not (context->>'can_change_type')::boolean or kind not in(
  'missing_goods','missing_goods_fractional','wrong_quantity','client_refused','no_order','expired_goods','near_expiration','damaged',
  'wrong_address','wrong_product','boleto_extension','delivery_delay','other')) then
  raise exception 'use_audited_delivery_correction' using errcode='23514';end if;
 update public.operational_events set description=v_description,severity=v_severity,event_type=kind,
  report_details=case when kind<>before_row.event_type then coalesce(report_details,'{}')-array['label','event_label'] else report_details end,
  updated_at=clock_timestamp() where tenant_id=tenant and id=event returning * into after_row;
 response:=jsonb_build_object('version',1,'tenant_id',tenant,'actor_id',actor,'request_id',request,'event_id',event,'amendment_id',amendment,'confirmed',true);
 insert into private.operational_event_amendments(id,tenant_id,event_id,actor_id,request_id,payload_hash,reason,before_event,after_event,response)
 values(amendment,tenant,event,actor,request,hash,reason,to_jsonb(before_row),to_jsonb(after_row),response);
 return response;
exception when lock_not_available then raise exception 'operational_event_concurrent_change' using errcode='40001';
end;$fn$;
revoke all on function public.amend_operator_event_v1(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.amend_operator_event_v1(jsonb) to authenticated;
comment on function public.amend_operator_event_v1(jsonb) is 'Audited, scoped report amendment. Delivery result and redelivery authorization use their native audited commands.';
notify pgrst,'reload schema';

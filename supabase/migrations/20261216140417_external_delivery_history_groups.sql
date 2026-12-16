set local lock_timeout='3s';
set local statement_timeout='30s';
create table public.external_delivery_history_groups(
 id uuid primary key,tenant_id uuid not null references public.tenants(id),actor_id uuid not null references auth.users(id),
 request_id uuid not null,label text not null check(length(label) between 1 and 2000),external_reference text,
 document_ids uuid[] not null,documents_snapshot jsonb not null,payload_hash text not null,response jsonb not null,
 created_at timestamptz not null default clock_timestamp(),unique(tenant_id,actor_id,request_id),
 check(cardinality(document_ids) between 1 and 10000)
);
create index external_delivery_history_tenant_date_idx on public.external_delivery_history_groups(tenant_id,created_at desc);
alter table public.external_delivery_history_groups enable row level security;
revoke all on public.external_delivery_history_groups from public,anon,authenticated,service_role;
grant select on public.external_delivery_history_groups to authenticated;
create policy external_delivery_history_operator_read on public.external_delivery_history_groups for select to authenticated
 using(public.is_tenant_operator_or_admin(tenant_id));
alter table public.fiscal_documents add column external_history_group_id uuid references public.external_delivery_history_groups(id) on delete restrict;
create index fiscal_document_external_history_idx on public.fiscal_documents(external_history_group_id) where external_history_group_id is not null;

create function private.guard_external_delivery_history_v1() returns trigger language plpgsql set search_path='' as $fn$
begin
 if tg_op='UPDATE' and old.external_history_group_id is not null and new.external_history_group_id is distinct from old.external_history_group_id then
  raise exception 'external_history_requires_administrative_review' using errcode='23514';end if;
 if new.external_history_group_id is not null then
  if new.load_id is not null or not exists(select 1 from public.external_delivery_history_groups g
    where g.id=new.external_history_group_id and g.tenant_id=new.tenant_id and new.id=any(g.document_ids)) then
   raise exception 'external_history_not_operational_cargo' using errcode='23514';end if;
 end if;
 return new;
end;$fn$;
revoke all on function private.guard_external_delivery_history_v1() from public,anon,authenticated,service_role;
create trigger guard_external_delivery_history before insert or update of external_history_group_id,load_id,tenant_id on public.fiscal_documents
 for each row execute function private.guard_external_delivery_history_v1();

create function public.create_external_delivery_history_v1(_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_tenant uuid;v_actor uuid:=auth.uid();v_request uuid;v_ids uuid[];v_hash text;v_label text;v_reference text;
 v_previous public.external_delivery_history_groups%rowtype;v_group uuid:=gen_random_uuid();v_response jsonb;v_snapshot jsonb;v_count int;
begin
 if jsonb_typeof(_payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(_payload) k
  where k not in('tenant_id','request_id','label','external_reference','document_ids','confirmed_external_delivery')) then
  raise exception 'invalid_external_history_command' using errcode='22023';end if;
 v_tenant:=(_payload->>'tenant_id')::uuid;v_request:=(_payload->>'request_id')::uuid;
 if v_actor is null or not coalesce(public.is_tenant_operator_or_admin(v_tenant),false) then raise exception 'not_authorized' using errcode='42501';end if;
 perform tenant_id from public.tenant_memberships where tenant_id=v_tenant and user_id=v_actor and active
  and role::text in('owner','admin','operator') for share nowait;
 if not found then raise exception 'not_authorized' using errcode='42501';end if;
 v_label:=nullif(btrim(_payload->>'label'),'');v_reference:=nullif(btrim(_payload->>'external_reference'),'');
 if v_request is null or v_label is null or length(v_label)>2000 or length(v_reference)>100
  or _payload->'confirmed_external_delivery' is distinct from 'true'::jsonb
  or jsonb_typeof(_payload->'document_ids') is distinct from 'array' then
  raise exception 'external_history_confirmation_required' using errcode='22023';end if;
 select array_agg(value::uuid order by value::uuid) into v_ids from jsonb_array_elements_text(_payload->'document_ids');
 if coalesce(cardinality(v_ids),0) not between 1 and 10000 or cardinality(v_ids)<>(select count(distinct id) from unnest(v_ids) ids(id)) then
  raise exception 'invalid_document_selection' using errcode='22023';end if;
 v_hash:=encode(sha256(convert_to(jsonb_build_object('label',v_label,'external_reference',v_reference,'document_ids',v_ids,'confirmed_external_delivery',true)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended(v_tenant::text||':'||v_actor::text||':external-history:'||v_request::text,0));
 select * into v_previous from public.external_delivery_history_groups where tenant_id=v_tenant and actor_id=v_actor and request_id=v_request;
 if found then
  if v_previous.payload_hash is distinct from v_hash then raise exception 'request_payload_mismatch' using errcode='22023';end if;
  return v_previous.response;
 end if;
 perform id from public.fiscal_documents where tenant_id=v_tenant and id=any(v_ids) order by id for update nowait;
 get diagnostics v_count=row_count;
 if v_count<>cardinality(v_ids) or exists(select 1 from public.fiscal_documents f where f.id=any(v_ids)
  and(f.tenant_id is distinct from v_tenant or f.document_type is distinct from 'inbound' or f.deleted_at is not null
   or f.status is distinct from 'confirmed' or f.load_id is not null or f.external_history_group_id is not null or f.current_delivery_attempt_id is not null))
  or exists(select 1 from public.current_load_items where fiscal_document_id=any(v_ids))
  or exists(select 1 from public.current_dispatch_stop_documents d join public.dispatch_stops s on s.id=d.dispatch_stop_id
   join public.dispatch_trips t on t.id=s.dispatch_trip_id where d.fiscal_document_id=any(v_ids)
    and(d.tenant_id is distinct from v_tenant or s.tenant_id is distinct from v_tenant or t.tenant_id is distinct from v_tenant
     or t.status not in('cancelled','completed','delivered','finished'))) then
  raise exception 'external_history_document_selection_changed' using errcode='23514';end if;
 select jsonb_agg(jsonb_build_object('id',id,'invoice_number',invoice_number,'remitter',remitter,
  'recipient',recipient,'recipient_city',recipient_city,'recipient_state',recipient_state) order by id)
 into v_snapshot from public.fiscal_documents where tenant_id=v_tenant and id=any(v_ids);
 v_response:=jsonb_build_object('mode','external_history','group_id',v_group,'tenant_id',v_tenant,'actor_id',v_actor,
  'request_id',v_request,'document_ids',v_ids,'document_count',cardinality(v_ids));
 insert into public.external_delivery_history_groups(id,tenant_id,actor_id,request_id,label,external_reference,document_ids,documents_snapshot,payload_hash,response)
 values(v_group,v_tenant,v_actor,v_request,v_label,v_reference,v_ids,v_snapshot,v_hash,v_response);
 update public.fiscal_documents set external_history_group_id=v_group where tenant_id=v_tenant and id=any(v_ids);
 return v_response;
exception when lock_not_available then raise exception 'external_history_concurrent_change' using errcode='40001';
end;$fn$;
revoke all on function public.create_external_delivery_history_v1(jsonb) from public,anon,service_role;
grant execute on function public.create_external_delivery_history_v1(jsonb) to authenticated;

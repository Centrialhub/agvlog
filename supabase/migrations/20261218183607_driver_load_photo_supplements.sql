create schema if not exists driver_photo_private;
revoke all on schema driver_photo_private from public,anon;
grant usage on schema driver_photo_private to authenticated,service_role;
create table driver_photo_private.load_access (
 tenant_id uuid not null references public.tenants(id),load_id uuid not null references public.loads(id),
 driver_id uuid not null references public.drivers(id),reason text not null check(length(reason)>=5),
 requested_via text not null,opened_at timestamptz not null default clock_timestamp(),expires_at timestamptz not null,
 primary key(tenant_id,load_id,driver_id),check(expires_at>opened_at)
);
create table driver_photo_private.photos (
 id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants(id),
 load_id uuid not null references public.loads(id),document_id uuid not null references public.fiscal_documents(id),
 driver_id uuid not null references public.drivers(id),actor_id uuid not null,request_id uuid not null,
 path text not null,created_at timestamptz not null default clock_timestamp(),
 unique(tenant_id,actor_id,request_id),unique(path)
);
alter table driver_photo_private.load_access enable row level security;
alter table driver_photo_private.photos enable row level security;
revoke all on driver_photo_private.load_access,driver_photo_private.photos from public,anon,authenticated;
grant all on driver_photo_private.load_access,driver_photo_private.photos to service_role;
create index driver_photo_access_driver_idx on driver_photo_private.load_access(tenant_id,driver_id,expires_at);
create index driver_photo_document_idx on driver_photo_private.photos(tenant_id,load_id,document_id,created_at);
create function driver_photo_private.preserve_photo() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'supplementary_photo_is_immutable' using errcode='55000';end$$;
revoke all on function driver_photo_private.preserve_photo() from public,anon,authenticated,service_role;
create trigger preserve_supplementary_photo before update or delete on driver_photo_private.photos for each row execute function driver_photo_private.preserve_photo();

create function driver_photo_private.context(_tenant uuid,_load uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();driver uuid;admin boolean;rows jsonb;
begin
 if actor is null or _tenant is null then raise exception 'photo_access_denied' using errcode='42501';end if;
 admin:=coalesce(public.is_tenant_operator_or_admin(_tenant),false);driver:=public.current_driver_id(_tenant);
 if not admin and driver is null then raise exception 'photo_access_denied' using errcode='42501';end if;
 select coalesce(jsonb_agg(x.item order by x.opened_at desc),'[]'::jsonb) into rows from(
  select g.opened_at,jsonb_build_object('id',l.id,'load_number',l.load_number,
   'can_upload',g.expires_at>now() and g.driver_id=driver and l.driver_id=driver,
   'documents',(select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'invoice_number',f.invoice_number,'recipient',f.recipient,'status',f.status,
    'photos',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'path',p.path,'created_at',p.created_at) order by p.created_at),'[]'::jsonb)
     from driver_photo_private.photos p where p.tenant_id=_tenant and p.load_id=l.id and p.document_id=f.id)) order by f.invoice_number,f.id),'[]'::jsonb)
    from public.fiscal_documents f where f.tenant_id=_tenant and f.load_id=l.id and f.deleted_at is null and f.document_type='inbound')) item
  from driver_photo_private.load_access g join public.loads l on l.id=g.load_id and l.tenant_id=g.tenant_id
  where g.tenant_id=_tenant and (_load is null or g.load_id=_load)
   and ((admin and _load is not null) or (g.driver_id=driver and l.driver_id=driver and g.expires_at>now()))
 )x;
 return jsonb_build_object('version',1,'tenant_id',_tenant,'actor_id',actor,'loads',rows);
end$$;

create function driver_photo_private.register_photo(_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();tenant uuid;load uuid;doc uuid;request uuid;driver uuid;path text;prefix text;
 existing driver_photo_private.photos%rowtype;photo driver_photo_private.photos%rowtype;object_metadata jsonb;
begin
 if actor is null then raise exception 'photo_access_denied' using errcode='42501';end if;
 if jsonb_typeof(_payload)<>'object' or _payload-array['tenant_id','load_id','document_id','request_id','path']<>'{}'::jsonb then raise exception 'invalid_supplement_payload' using errcode='22023';end if;
 tenant:=(_payload->>'tenant_id')::uuid;load:=(_payload->>'load_id')::uuid;doc:=(_payload->>'document_id')::uuid;request:=(_payload->>'request_id')::uuid;path:=_payload->>'path';
 if tenant is null or load is null or doc is null or request is null or path is null or length(path)>1000 then raise exception 'invalid_supplement_payload' using errcode='22023';end if;
 driver:=public.current_driver_id(tenant);
 if driver is null or not exists(select 1 from driver_photo_private.load_access g join public.loads l on l.id=g.load_id and l.tenant_id=g.tenant_id
  where g.tenant_id=tenant and g.load_id=load and g.driver_id=driver and l.driver_id=driver and g.expires_at>now()) then raise exception 'photo_access_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(tenant::text||':'||actor::text||':'||request::text,0));
 select * into existing from driver_photo_private.photos p where p.tenant_id=tenant and p.actor_id=actor and p.request_id=request;
 if found then
  if existing.load_id<>load or existing.document_id<>doc or existing.path<>path then raise exception 'supplement_request_mismatch' using errcode='22023';end if;
  photo:=existing;
 else
  perform 1 from public.fiscal_documents f where f.id=doc and f.tenant_id=tenant and f.load_id=load and f.deleted_at is null and f.document_type='inbound' for share;
  if not found then raise exception 'supplement_document_changed' using errcode='40001';end if;
  prefix:=tenant::text||'/load-photo-supplements/'||actor::text||'/'||load::text||'/'||doc::text||'/'||request::text||'/';
  if left(path,length(prefix))<>prefix or path like '%..%' then raise exception 'invalid_supplement_path' using errcode='22023';end if;
  select metadata into object_metadata from storage.objects where bucket_id='receipts' and name=path;
  if not found or coalesce(object_metadata->>'mimetype','') not in('image/jpeg','image/png','image/webp','image/heic','image/heif')
   or coalesce(object_metadata->>'size','')!~'^[0-9]+$' then raise exception 'supplement_upload_missing' using errcode='22023';end if;
  if (object_metadata->>'size')::bigint not between 1 and 10485760 then raise exception 'invalid_supplement_size' using errcode='22023';end if;
  insert into driver_photo_private.photos(tenant_id,load_id,document_id,driver_id,actor_id,request_id,path)
   values(tenant,load,doc,driver,actor,request,path) returning * into photo;
 end if;
 return jsonb_build_object('version',1,'tenant_id',tenant,'actor_id',actor,'request_id',request,'load_id',load,'document_id',doc,'photo_id',photo.id,'path',photo.path,'status','confirmed','delivery_outcomes_preserved',true);
end$$;
revoke all on function driver_photo_private.context(uuid,uuid),driver_photo_private.register_photo(jsonb) from public,anon,service_role;
grant execute on function driver_photo_private.context(uuid,uuid),driver_photo_private.register_photo(jsonb) to authenticated;
create function public.get_driver_load_photo_supplements(_tenant_id uuid,_load_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$select driver_photo_private.context(_tenant_id,_load_id)$$;
create function public.register_driver_load_photo_supplement(_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select driver_photo_private.register_photo(_payload)$$;
revoke all on function public.get_driver_load_photo_supplements(uuid,uuid),public.register_driver_load_photo_supplement(jsonb) from public,anon,service_role;
grant execute on function public.get_driver_load_photo_supplements(uuid,uuid),public.register_driver_load_photo_supplement(jsonb) to authenticated;
-- Extend the current evidence-retention predicate without replacing any legacy
-- financial/delivery branches or changing its OID/ACL. Fail on an unreviewed body.
do $migration$
declare original text;marker text:=E'\nbegin\n';addition text:=E'  if _bucket=''receipts'' and split_part(_path,''/'',2)=''load-photo-supplements''\n    and exists(select 1 from driver_photo_private.photos p where p.path=_path and (_tenant_id is null or p.tenant_id=_tenant_id)) then\n    return true;\n  end if;\n';
begin
 if (select md5(prosrc) from pg_proc where oid='storage_evidence_private.is_retained(text,text,uuid)'::regprocedure)<>'4a6e9c62da47b0a6289a5339b3c7649e' then raise exception 'evidence_retention_source_changed';end if;
 original:=pg_get_functiondef('storage_evidence_private.is_retained(text,text,uuid)'::regprocedure);
 if (length(original)-length(replace(original,marker,'')))/length(marker)<>1 then raise exception 'evidence_retention_marker_changed';end if;
 execute replace(original,marker,marker||addition);
end;$migration$;

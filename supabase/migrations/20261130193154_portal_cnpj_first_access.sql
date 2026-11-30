-- CNPJ bootstrap is an enrollment credential, never an authenticated password.
-- Auth and portal access are created atomically only after a new password was supplied.
create table private.portal_cnpj_enrollments (
  cnpj text primary key check(cnpj ~ '^[0-9]{14}$'),
  tenant_id uuid not null references public.tenants(id),
  client_id uuid not null references public.clients(id),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  activated_at timestamptz,
  user_id uuid references auth.users(id),
  claim_nonce text,
  claim_until timestamptz,
  attempts integer not null default 0,
  attempt_window timestamptz not null default clock_timestamp(),
  unique(tenant_id,client_id)
);
alter table private.portal_cnpj_enrollments enable row level security;
revoke all on private.portal_cnpj_enrollments from public,anon,authenticated,service_role;

create function private.manage_portal_cnpj_enrollment(_tenant_id uuid,_client_id uuid,_enable boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_cnpj text; v_row private.portal_cnpj_enrollments%rowtype;
begin
  if auth.uid() is null or not exists(select 1 from public.tenant_memberships
    where tenant_id=_tenant_id and user_id=auth.uid() and active and role in ('owner','admin')) then
    raise exception 'portal_admin_required' using errcode='42501';
  end if;
  select regexp_replace(coalesce(tax_id,''),'[^0-9]','','g') into v_cnpj from public.clients
    where id=_client_id and tenant_id=_tenant_id and active;
  if v_cnpj is null or length(v_cnpj)<>14 or v_cnpj ~ '^([0-9])\1{13}$' then
    raise exception 'Cliente precisa de um CNPJ válido e estar ativo.';
  end if;
  if _enable then
    insert into private.portal_cnpj_enrollments(cnpj,tenant_id,client_id,created_by)
      values(v_cnpj,_tenant_id,_client_id,auth.uid()) on conflict do nothing;
  end if;
  select * into v_row from private.portal_cnpj_enrollments where cnpj=v_cnpj;
  if v_row.cnpj is not null and (v_row.tenant_id<>_tenant_id or v_row.client_id<>_client_id) then
    raise exception 'Este CNPJ já possui um acesso vinculado a outro cadastro. Solicite revisão ao administrador.';
  end if;
  return jsonb_build_object('cnpj',v_cnpj,'status',case when v_row.cnpj is null then 'not_enabled'
    when v_row.user_id is null then 'pending' else 'activated' end);
end $$;
create function public.manage_portal_cnpj_enrollment_v1(_tenant_id uuid,_client_id uuid,_enable boolean default false)
returns jsonb language sql security invoker set search_path='' as $$
 select private.manage_portal_cnpj_enrollment(_tenant_id,_client_id,_enable)
$$;
revoke all on function private.manage_portal_cnpj_enrollment(uuid,uuid,boolean) from public,anon,service_role;
revoke all on function public.manage_portal_cnpj_enrollment_v1(uuid,uuid,boolean) from public,anon,service_role;
grant execute on function private.manage_portal_cnpj_enrollment(uuid,uuid,boolean) to authenticated;
grant execute on function public.manage_portal_cnpj_enrollment_v1(uuid,uuid,boolean) to authenticated;

-- Service-only writer. Return failures rather than raising so rate counters commit.
create function private.claim_portal_cnpj_enrollment(_cnpj text,_initial text,_nonce text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_row private.portal_cnpj_enrollments%rowtype; v_email text;
begin
  if _cnpj !~ '^[0-9]{14}$' or length(coalesce(_nonce,''))<32 then return '{"ok":false}'::jsonb; end if;
  select * into v_row from private.portal_cnpj_enrollments where cnpj=_cnpj for update;
  if v_row.cnpj is null or v_row.user_id is not null then return '{"ok":false}'::jsonb; end if;
  if not exists(select 1 from public.clients where id=v_row.client_id and tenant_id=v_row.tenant_id and active
    and regexp_replace(coalesce(tax_id,''),'[^0-9]','','g')=_cnpj)
    or not exists(select 1 from public.tenant_memberships where tenant_id=v_row.tenant_id
      and user_id=v_row.created_by and active and role in ('owner','admin')) then
    return '{"ok":false}'::jsonb;
  end if;
  if v_row.attempt_window<clock_timestamp()-interval '15 minutes' then
    v_row.attempts:=0;
    update private.portal_cnpj_enrollments set attempts=0,attempt_window=clock_timestamp() where cnpj=_cnpj;
  end if;
  if v_row.attempts>=5 or v_row.claim_until>clock_timestamp() then return '{"ok":false}'::jsonb; end if;
  update private.portal_cnpj_enrollments set attempts=attempts+1 where cnpj=_cnpj;
  if _initial is distinct from left(_cnpj,4) then return '{"ok":false}'::jsonb; end if;
  v_email:=_cnpj||'@cliente.agvlog.invalid';
  -- Never reset or attach an existing Auth account through the bootstrap path.
  if exists(select 1 from auth.users where lower(email)=v_email) then return '{"ok":false}'::jsonb; end if;
  update private.portal_cnpj_enrollments set claim_nonce=_nonce,claim_until=clock_timestamp()+interval '2 minutes' where cnpj=_cnpj;
  perform public.prepare_auth_invite_v2(v_email,v_row.tenant_id,v_row.created_by,_nonce,'client',v_row.client_id,'full',
    '{"can_download_documents":true,"can_view_financial":false,"can_open_occurrences":false,"can_request_pickup":false,"can_view_vehicle_live":false,"can_view_driver_contact":false}'::jsonb);
  return jsonb_build_object('ok',true,'email',v_email);
end $$;
create function public.claim_portal_cnpj_enrollment_v1(_cnpj text,_initial text,_nonce text)
returns jsonb language sql security invoker set search_path='' as $$
 select private.claim_portal_cnpj_enrollment(_cnpj,_initial,_nonce)
$$;
create function private.release_portal_cnpj_enrollment(_cnpj text,_nonce text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.cancel_auth_invite(_cnpj||'@cliente.agvlog.invalid',_nonce);
  update private.portal_cnpj_enrollments set claim_nonce=null,claim_until=null
    where cnpj=_cnpj and claim_nonce=_nonce and user_id is null;
end $$;
create function public.release_portal_cnpj_enrollment_v1(_cnpj text,_nonce text)
returns void language sql security invoker set search_path='' as $$
 select private.release_portal_cnpj_enrollment(_cnpj,_nonce)
$$;
revoke all on function private.claim_portal_cnpj_enrollment(text,text,text),
 public.claim_portal_cnpj_enrollment_v1(text,text,text),private.release_portal_cnpj_enrollment(text,text),
 public.release_portal_cnpj_enrollment_v1(text,text) from public,anon,authenticated;
grant execute on function private.claim_portal_cnpj_enrollment(text,text,text),
 public.claim_portal_cnpj_enrollment_v1(text,text,text),private.release_portal_cnpj_enrollment(text,text),
 public.release_portal_cnpj_enrollment_v1(text,text) to service_role;

-- Runs before the existing invitation guard strips the one-use nonce.
create function private.check_portal_cnpj_auth_insert()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_row private.portal_cnpj_enrollments%rowtype;
begin
 if lower(coalesce(new.email,'')) like '%@cliente.agvlog.invalid' then
  select * into v_row from private.portal_cnpj_enrollments
    where cnpj=split_part(lower(new.email),'@',1) for update;
  if v_row.cnpj is null or v_row.user_id is not null or v_row.claim_until is null
    or v_row.claim_until<=clock_timestamp() or v_row.claim_nonce is null
    or v_row.claim_nonce is distinct from (new.raw_user_meta_data->>'agvlog_invite_nonce')
    or coalesce(new.encrypted_password,'')='' then
    raise exception 'portal_enrollment_required' using errcode='28000';
  end if;
  -- Recheck and hold these rows through Auth commit. A concurrent CNPJ change,
  -- client deactivation or admin revocation cannot grant stale access.
  perform 1 from public.clients where id=v_row.client_id and tenant_id=v_row.tenant_id and active
    and regexp_replace(coalesce(tax_id,''),'[^0-9]','','g')=v_row.cnpj for share;
  if not found then raise exception 'portal_enrollment_required' using errcode='28000'; end if;
  perform 1 from public.tenant_memberships where tenant_id=v_row.tenant_id and user_id=v_row.created_by
    and active and role in ('owner','admin') for share;
  if not found then raise exception 'portal_enrollment_required' using errcode='28000'; end if;
 end if;
 return new;
end $$;
create trigger cnpj_portal_enrollment_before_auth_insert before insert on auth.users
 for each row execute function private.check_portal_cnpj_auth_insert();
create function private.complete_portal_cnpj_auth_insert()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_row private.portal_cnpj_enrollments%rowtype;
begin
 if lower(coalesce(new.email,'')) like '%@cliente.agvlog.invalid' then
  select * into v_row from private.portal_cnpj_enrollments where cnpj=split_part(lower(new.email),'@',1) for update;
  if v_row.cnpj is null or v_row.user_id is not null or not exists(select 1 from public.client_portal_access
    where user_id=new.id and tenant_id=v_row.tenant_id and client_id=v_row.client_id and active
      and access_type='full' and not can_open_occurrences and not can_request_pickup and not can_view_financial) then
    raise exception 'portal_enrollment_access_missing';
  end if;
  update private.portal_cnpj_enrollments set user_id=new.id,activated_at=clock_timestamp(),claim_nonce=null,claim_until=null where cnpj=v_row.cnpj;
 end if;
 return new;
end $$;
create trigger zz_cnpj_portal_enrollment_after_auth_insert after insert on auth.users
 for each row execute function private.complete_portal_cnpj_auth_insert();
revoke all on function private.check_portal_cnpj_auth_insert(),private.complete_portal_cnpj_auth_insert()
 from public,anon,authenticated,service_role;

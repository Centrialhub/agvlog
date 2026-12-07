do $preflight$ begin
 if md5(pg_get_functiondef('private.bind_dispatch_trip_tracker()'::regprocedure)) is distinct from '376f64e8a0401b3f438ef445292b617a'
 or (select proacl::text from pg_proc where oid='private.bind_dispatch_trip_tracker()'::regprocedure) is distinct from '{postgres=X/postgres}' then raise exception 'trip_tracker_binding_contract_changed';end if;
end;$preflight$;

-- SSX availability is not a tracker enrollment for every vehicle.
-- Configured vehicles retain all temporal, ambiguity and mismatch guards.
create or replace function private.bind_dispatch_trip_tracker()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_link uuid;
  v_count integer;
  v_ssx_required boolean := false;
begin
  if new.status not in ('in_transit','in_progress') then return new; end if;
  select exists(select 1 from public.tenant_feature_policy p
      where p.tenant_id=new.tenant_id and p.feature_key='ssx_enabled' and p.enabled)
    and not exists(select 1 from public.tenant_feature_policy p
      where p.tenant_id=new.tenant_id and p.feature_key='ssx_kill_switch' and p.enabled)
    into v_ssx_required;
  select count(*),(array_agg(id order by id))[1] into v_count,v_link from public.vehicle_tracker_links
    where tenant_id=new.tenant_id and vehicle_id=new.vehicle_id and active
      and start_at<=coalesce(new.actual_start_at,clock_timestamp())
      and (end_at is null or end_at>coalesce(new.actual_start_at,clock_timestamp()));
  if v_count>1 then raise exception 'trip_tracker_binding_ambiguous' using errcode='23505'; end if;
  if v_ssx_required and v_count<>1 and exists (
    select 1 from public.vehicle_tracker_links configured
    where configured.tenant_id=new.tenant_id and configured.vehicle_id=new.vehicle_id
  ) then raise exception 'trip_tracker_binding_required' using errcode='23514'; end if;
  if new.tracker_link_id is not null and new.tracker_link_id is distinct from v_link then
    raise exception 'trip_tracker_binding_mismatch' using errcode='23514';
  end if;
  new.tracker_link_id:=v_link;
  return new;
end;
$function$;

revoke all on function private.bind_dispatch_trip_tracker() from public,anon,authenticated,service_role;

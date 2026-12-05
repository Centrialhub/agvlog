-- Synthetic seven-user seed only: driver report, identical replay and administrative receipt.
begin;
set local statement_timeout='30s';
do $guard$ begin
 if (select count(*) from auth.users)<>7 or (select count(*) from auth.users where email like '%@agvlog-e2e.invalid')<>7 then raise exception 'isolated_seed_required';end if;
end;$guard$;
select set_config('request.headers','{"x-agvlog-tenant-id":"20000000-0000-4000-8000-000000000001"}',true);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","active_tenant_id":"20000000-0000-4000-8000-000000000001"}',true);
set local role authenticated;
do $driver$ declare r jsonb;again jsonb;req uuid:=gen_random_uuid();p jsonb:=jsonb_build_object(
 'trip_id','80000000-0000-4000-8000-000000000001','stop_id','82000000-0000-4000-8000-000000000001',
 'client_id',null,'event_type','missing_goods','severity','medium',
 'description','FALTA DE MERCADORIA - NF QA 999001 - Produto QA: 2 unidades ausentes');begin
 r:=public.driver_apply_offline_command_v1('20000000-0000-4000-8000-000000000001',req,'occurrence',p);
 again:=public.driver_apply_offline_command_v1('20000000-0000-4000-8000-000000000001',req,'occurrence',p);
 if r->'confirmed' is distinct from 'true'::jsonb or again->'replayed' is distinct from 'true'::jsonb or r->>'entity_id'<>again->>'entity_id' then raise exception 'audio_occurrence_not_confirmed_or_duplicated';end if;
 perform set_config('agvlog_qa.audio_event_id',r->>'entity_id',true);
end;$driver$;
reset role;
select set_config('request.jwt.claim.sub',(select user_id::text from public.tenant_memberships where tenant_id='20000000-0000-4000-8000-000000000001' and active and role::text in('owner','admin','operator') order by user_id limit 1),true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'role','authenticated','active_tenant_id','20000000-0000-4000-8000-000000000001')::text,true);
set local role authenticated;
do $admin$ declare p jsonb;begin
 p:=public.list_operational_events_page_v1('20000000-0000-4000-8000-000000000001','{"status":"open","type":"missing_goods"}',500,null);
 if p->>'actor_id'<>auth.uid()::text or not exists(select 1 from jsonb_array_elements(p->'items') entry where entry->>'id'=current_setting('agvlog_qa.audio_event_id') and entry->>'description'='FALTA DE MERCADORIA - NF QA 999001 - Produto QA: 2 unidades ausentes') then raise exception 'audio_occurrence_missing_from_admin';end if;
end;$admin$;
rollback;

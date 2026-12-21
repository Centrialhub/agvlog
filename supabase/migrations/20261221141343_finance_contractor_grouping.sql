set local lock_timeout='3s';
set local statement_timeout='60s';

-- Commercial grouping only. Recipient identities and legal title debtors stay intact.
create function finance_private.contractor_from_tax(_tenant uuid,_tax text) returns uuid
language sql stable set search_path='' as $fn$
 select case when count(*)=1 then (array_agg(c.id))[1] end
 from public.clients c where c.tenant_id=_tenant and c.is_supplier is true
 and length(regexp_replace(coalesce(_tax,''),'[^0-9]','','g')) in(11,14)
 and regexp_replace(coalesce(c.tax_id,''),'[^0-9]','','g')=regexp_replace(coalesce(_tax,''),'[^0-9]','','g')
$fn$;
revoke all on function finance_private.contractor_from_tax(uuid,text) from public,anon,authenticated,service_role;

create function finance_private.receivable_contractor_id(_tenant uuid,_id uuid) returns uuid
language plpgsql stable set search_path='' as $fn$
declare r public.receivables%rowtype;resolved uuid;explicit_supplier uuid;n integer;known integer;different integer;
begin
 select * into r from public.receivables where tenant_id=_tenant and id=_id;
 if not found then return null;end if;
 select id into explicit_supplier from public.clients where tenant_id=_tenant and id=r.client_id and is_supplier is true;
 with refs as(
  select f.id,f.remitter_cnpj from public.fiscal_documents f where f.tenant_id=_tenant and f.id=r.fiscal_document_id
  union
  select f.id,f.remitter_cnpj from public.cte_documents c join public.fiscal_documents f
   on f.tenant_id=c.tenant_id and f.id=any(c.fiscal_document_ids)
   where c.tenant_id=_tenant and c.id=r.cte_document_id
 ), parties as(select finance_private.contractor_from_tax(_tenant,remitter_cnpj) id from refs)
 select count(*),count(id),count(distinct id),(array_agg(id) filter(where id is not null))[1] into n,known,different,resolved from parties;
 if n>0 then
  if n<>known or different<>1 or(explicit_supplier is not null and explicit_supplier<>resolved) then return null;end if;
  return resolved;
 end if;
 -- Manual titles retain their explicitly chosen party. No recipient is inferred.
 if r.fiscal_document_id is not null or r.cte_document_id is not null then return null;end if;
 return (select id from public.clients where tenant_id=_tenant and id=r.client_id);
end;$fn$;
revoke all on function finance_private.receivable_contractor_id(uuid,uuid) from public,anon,authenticated,service_role;

create function finance_private.contractor_directory(_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare result jsonb;
begin
 perform finance_private.require_access(_tenant);
 with referenced as materialized(
  select finance_private.receivable_contractor_id(_tenant,r.id) id from public.receivables r where r.tenant_id=_tenant
  union select client_id from public.client_invoices where tenant_id=_tenant
  union select client_id from public.closing_reports where tenant_id=_tenant
  union select payer_client_id from public.closing_reports where tenant_id=_tenant
 ) select jsonb_build_object('version',1,'tenant_id',_tenant,'actor_id',auth.uid(),'rows',coalesce(jsonb_agg(to_jsonb(c) order by c.company_name,c.id),'[]')) into result
 from public.clients c where c.tenant_id=_tenant and(c.is_supplier is true
  or c.id in(select id from referenced));
 return result;
end;$fn$;
revoke all on function finance_private.contractor_directory(uuid) from public,anon,service_role;
grant execute on function finance_private.contractor_directory(uuid) to authenticated;
create function public.get_finance_contractor_directory(_tenant_id uuid) returns jsonb
language sql stable set search_path='' as $fn$select finance_private.contractor_directory(_tenant_id)$fn$;
revoke all on function public.get_finance_contractor_directory(uuid) from public,anon,service_role;
grant execute on function public.get_finance_contractor_directory(uuid) to authenticated;

-- Guard each live reader; preserve unrelated fiscal, credit, payment and evidence rules.
do $patch$
declare source text;replacement text;signature text;expected text;old text;new text;entry jsonb;
begin
 for entry in select value from jsonb_array_elements($json$[
 {"signature":"finance_private.receivable_portfolio_summary(uuid,date,date,uuid)","hash":"8ffe9c900354b98974ceb7ff5f72b121","old":"(_client is null or r.client_id=_client)","new":"(_client is null or finance_private.receivable_contractor_id(_tenant,r.id)=_client)"},
 {"signature":"finance_private.fiscal_dashboard_summary(uuid,date,date,uuid,text)","hash":"73dfebd8dcc9df56b71e5e9ea17046e0","old":"(_client is null or r.client_id=_client)","new":"(_client is null or finance_private.receivable_contractor_id(_tenant,r.id)=_client)"},
 {"signature":"finance_private.receivables_page_v3(uuid,text,text,uuid,date,date,jsonb,text)","hash":"c43dbf86380fe8caf3b38911015df8bb","old":"(_client is null or r.client_id=_client)","new":"(_client is null or finance_private.receivable_contractor_id(_tenant,r.id)=_client)"},
 {"signature":"public.get_closing_report_sources(uuid,jsonb)","hash":"4894993a08155ae5ec040f9b531399d2","old":"source->'document'->>'client_id'=v_client::text","new":"finance_private.contractor_from_tax(_tenant_id,source->'document'->>'remitter_cnpj')=v_client"}
 ]$json$::jsonb) loop
  signature:=entry->>'signature';expected:=entry->>'hash';old:=entry->>'old';new:=entry->>'new';
  if(select md5(replace(prosrc,E'\r\n',E'\n')) from pg_proc where oid=signature::regprocedure)<>expected then raise exception 'finance_contractor_reader_baseline_changed: %',signature;end if;
  source:=pg_get_functiondef(signature::regprocedure);replacement:=replace(source,old,new);
  if replacement=source then raise exception 'finance_contractor_patch_missing: %',signature;end if;
  if signature like '%receivables_page_v3%' then
   replacement:=replace(replacement,'select r.*,case when u.receivable_id',
    'select r.*,finance_private.receivable_contractor_id(_tenant,r.id) contractor_id,(select company_name from public.clients where tenant_id=_tenant and id=finance_private.receivable_contractor_id(_tenant,r.id)) contractor_name,case when u.receivable_id');
   replacement:=replace(replacement,$find$r.description,r.invoice_number,c.company_name$find$,$to$r.description,r.invoice_number,c.company_name,(select company_name from public.clients where tenant_id=_tenant and id=finance_private.receivable_contractor_id(_tenant,r.id))$to$);
  end if;
  execute replacement;
 end loop;
 select pg_get_functiondef(oid) into source from pg_proc where oid='finance_private.unbilled_freight_rows(uuid)'::regprocedure;
 if(select md5(replace(prosrc,E'\r\n',E'\n')) from pg_proc where oid='finance_private.unbilled_freight_rows(uuid)'::regprocedure)<>'ad6076c682b7877dc476f8f400c04593' then raise exception 'finance_contractor_freight_baseline_changed';end if;
 replacement:=replace(source,'null::uuid attempt_id,e.client_id,e.issue_date','null::uuid attempt_id,finance_private.contractor_from_tax(_tenant,e.remitter_cnpj) client_id,e.issue_date');
 replacement:=replace(replacement,$find$e.client_id is null or not exists(select 1 from public.clients c where c.tenant_id=_tenant and c.id=e.client_id)$find$,$to$finance_private.contractor_from_tax(_tenant,e.remitter_cnpj) is null$to$);
 replacement:=replace(replacement,'a.fiscal_document_id,a.id,d.client_id,','a.fiscal_document_id,a.id,finance_private.contractor_from_tax(_tenant,d.remitter_cnpj),');
 if replacement=source then raise exception 'finance_contractor_freight_patch_missing';end if;
 execute replacement;
end;$patch$;

create function finance_private.contractor_groups(_tenant uuid,_from date,_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare result jsonb;directory jsonb;
begin
 perform finance_private.require_access(_tenant);
 if (_from is not null and not isfinite(_from))or(_to is not null and not isfinite(_to))or _from>_to then raise exception 'finance_invalid_filters' using errcode='22023';end if;
 directory:=finance_private.contractor_directory(_tenant);
 with docs as materialized(
  select f.*,finance_private.contractor_from_tax(_tenant,f.remitter_cnpj) contractor from public.fiscal_documents f
  where f.tenant_id=_tenant and f.document_type='inbound' and f.deleted_at is null and f.status<>'cancelled'
  and((_from is null or f.issue_date>=_from)and(_to is null or f.issue_date<=_to)or f.issue_date is null)
 ), titles as materialized(
  select r.*,finance_private.receivable_contractor_id(_tenant,r.id) contractor from public.receivables r where r.tenant_id=_tenant
  and(r.created_at is null or not isfinite(r.created_at)or((_from is null or r.created_at>=(_from::timestamp at time zone 'America/Sao_Paulo'))and(_to is null or r.created_at<((_to+1)::timestamp at time zone 'America/Sao_Paulo'))))
 ), parties as(select(value->>'id')::uuid id,value->>'company_name' name,value->>'tax_id' tax_id from jsonb_array_elements(directory->'rows')),
 rows as(select p.*,(select count(*) from docs d where d.contractor=p.id) document_count,
  (select count(distinct coalesce(d.client_id::text,nullif(d.recipient_cnpj,''),nullif(d.recipient,''),d.id::text)) from docs d where d.contractor=p.id) recipient_count,
  finance_private.receivable_portfolio_summary(_tenant,_from,_to,p.id) portfolio from parties p)
 select jsonb_build_object('version',1,'tenant_id',_tenant,'actor_id',auth.uid(),'from',_from,'to',_to,
  'unassigned_documents',(select count(*) from docs where contractor is null),
  'unassigned_titles',(select count(*) from titles where contractor is null),
  'rows',coalesce((select jsonb_agg(to_jsonb(r) order by r.name,r.id) from rows r),'[]')) into result;
 return result;
end;$fn$;
revoke all on function finance_private.contractor_groups(uuid,date,date) from public,anon,service_role;
grant execute on function finance_private.contractor_groups(uuid,date,date) to authenticated;
create function public.get_finance_contractor_groups(_tenant_id uuid,_from date default null,_to date default null) returns jsonb
language sql stable set search_path='' as $fn$select finance_private.contractor_groups(_tenant_id,_from,_to)$fn$;
revoke all on function public.get_finance_contractor_groups(uuid,date,date) from public,anon,service_role;
grant execute on function public.get_finance_contractor_groups(uuid,date,date) to authenticated;

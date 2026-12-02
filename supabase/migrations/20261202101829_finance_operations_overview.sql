-- Read-only operational finance workspace. No titles, payments or fiscal effects are created.
create or replace function finance_private.operations_overview(_tenant uuid,_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare result jsonb;
begin
 if not finance_private.can_access(_tenant) then raise exception 'finance_access_denied' using errcode='42501';end if;
 if _page is null or _page<1 or _page>100000 then raise exception 'finance_invalid_page' using errcode='22023';end if;
 with trip_loads as materialized (
  select t.id trip_id,t.load_id from public.dispatch_trips t where t.tenant_id=_tenant and t.load_id is not null and t.status<>'cancelled'
  union select tl.dispatch_trip_id,tl.load_id from public.dispatch_trip_loads tl
   join public.dispatch_trips t on t.tenant_id=tl.tenant_id and t.id=tl.dispatch_trip_id
   where tl.tenant_id=_tenant and t.status<>'cancelled'
 ), title_loads as materialized (
  select r.id title_id,r.load_id from public.receivables r where r.tenant_id=_tenant and r.status<>'cancelled' and r.load_id is not null
  union select r.id,unnest(c.load_ids) from public.receivables r
   join public.cte_documents c on c.tenant_id=r.tenant_id and (c.id=r.cte_document_id or c.id=r.fiscal_document_id
    or exists(select 1 from public.finance_fiscal_receivable_origins o where o.tenant_id=r.tenant_id and o.receivable_id=r.id and o.state='active' and o.doc_type='cte' and (o.source_id=c.id or o.fiscal_identity=c.access_key)))
   where r.tenant_id=_tenant and r.status<>'cancelled'
 ), title_trips as materialized (
  select distinct tl.title_id,l.trip_id from title_loads tl join trip_loads l on l.load_id=tl.load_id
 ), title_scope as materialized (
  select title_id,count(*) trips from title_trips group by title_id
 ), selected as materialized (
  select t.*,d.name driver_name,v.plate from public.dispatch_trips t
   left join public.drivers d on d.tenant_id=t.tenant_id and d.id=t.driver_id
   left join public.vehicles v on v.tenant_id=t.tenant_id and v.id=t.vehicle_id
  where t.tenant_id=_tenant order by t.created_at desc,t.id desc limit 30 offset ((_page-1)*30)
 ), details as (
  select jsonb_build_object('id',t.id,'status',t.status,'created_at',t.created_at,'driver_name',t.driver_name,'plate',t.plate,
   'loads',coalesce((select string_agg(l.load_number,', ' order by l.load_number) from trip_loads tl join public.loads l on l.tenant_id=_tenant and l.id=tl.load_id where tl.trip_id=t.id),''),
   'title_count',(select count(*) from title_trips tt where tt.trip_id=t.id),
   'shared_title_count',(select count(*) from title_trips tt join title_scope ts using(title_id) where tt.trip_id=t.id and ts.trips>1),
   'receivable_cents',(select coalesce(sum(round(r.amount*100)),0)::text from title_trips tt join title_scope ts using(title_id) join public.receivables r on r.tenant_id=_tenant and r.id=tt.title_id where tt.trip_id=t.id and ts.trips=1),
   'recorded_cost_cents',(select coalesce(sum(c.amount*100),0)::bigint::text from finance_private.canonical_trip_costs(_tenant,t.id) c),
   'driver_pending_count',(select count(*) from public.driver_expenses e where e.tenant_id=_tenant and e.dispatch_trip_id=t.id and e.approval_status='pending'),
   'driver_approved_count',(select count(*) from public.driver_expenses e where e.tenant_id=_tenant and e.dispatch_trip_id=t.id and e.approval_status='approved'),
   'payable_count',(select count(*) from public.payables p where p.tenant_id=_tenant and p.dispatch_trip_id=t.id and p.status<>'cancelled'),
   'settlement_count',(select count(*) from public.driver_settlements s where s.tenant_id=_tenant and s.dispatch_trip_id=t.id),
   'settlement_needs_review',(select count(*) from public.driver_settlements s where s.tenant_id=_tenant and s.dispatch_trip_id=t.id and (s.needs_recalculation or s.status in('pending_review','in_review','reopened')))
  ) row,t.created_at,t.id from selected t
 )
 select jsonb_build_object('version',1,'tenant_id',_tenant,'page',_page,'page_size',30,
  'total_trips',(select count(*) from public.dispatch_trips where tenant_id=_tenant),
  'rows',coalesce((select jsonb_agg(row order by created_at desc,id desc) from details),'[]'::jsonb),
  'coverage',jsonb_build_object(
   'authorized_cte',(select count(*) from public.cte_documents c where c.tenant_id=_tenant and c.status='authorized'),
   'cte_without_title',(select count(*) from public.cte_documents c where c.tenant_id=_tenant and c.status='authorized' and not exists(
    select 1 from public.receivables r where r.tenant_id=_tenant and r.status<>'cancelled' and (r.cte_document_id=c.id or r.fiscal_document_id=c.id or exists(
     select 1 from public.finance_fiscal_receivable_origins o where o.tenant_id=_tenant and o.receivable_id=r.id and o.state='active' and o.doc_type='cte' and (o.source_id=c.id or o.fiscal_identity=c.access_key))))),
   'received_cte_references',(select count(distinct access_key) from public.contractor_cte_sources where tenant_id=_tenant),
   'payables_without_trip',(select count(*) from public.payables where tenant_id=_tenant and status<>'cancelled' and dispatch_trip_id is null),
   'titles_without_trip',(select count(*) from public.receivables r where r.tenant_id=_tenant and r.status<>'cancelled' and not exists(select 1 from title_trips tt where tt.title_id=r.id)),
   'shared_titles',(select count(*) from title_scope where trips>1)
  )) into result;
 return result;
end;$function$;
revoke all on function finance_private.operations_overview(uuid,integer) from public,anon,authenticated;
grant execute on function finance_private.operations_overview(uuid,integer) to authenticated;
create or replace function public.get_finance_operations_overview(_tenant_id uuid,_page integer default 1)
returns jsonb language sql stable security invoker set search_path='' as $function$
 select finance_private.operations_overview(_tenant_id,_page);
$function$;
revoke all on function public.get_finance_operations_overview(uuid,integer) from public,anon;
grant execute on function public.get_finance_operations_overview(uuid,integer) to authenticated;

set local lock_timeout='3s';
create or replace function public.operations_delivery_monitor_v1(_tenant_id uuid,_search text default '',_page integer default 0,_days integer default 30,_state text default 'active') returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare v_result jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_tenant_operator_or_admin(_tenant_id),false) then raise exception 'not_authorized' using errcode='42501';end if;
 if _page is null or _page<0 or _page>100000 or _days is null or _days not in(7,30,90,0) or _state is null or _state not in('active','all','delivered') or length(coalesce(_search,''))>100 then raise exception 'invalid_monitor_filters' using errcode='22023';end if;
 with selected as materialized(
  select l.id,l.load_number,l.status,l.created_at,l.scheduled_load_at,l.destination,v.plate,d.name driver_name
  from public.loads l left join public.vehicles v on v.id=l.vehicle_id and v.tenant_id=l.tenant_id
  left join public.drivers d on d.id=l.driver_id and d.tenant_id=l.tenant_id
  where l.tenant_id=_tenant_id and l.operational_archived_at is null and l.status<>'cancelled'
   and(_days=0 or coalesce(l.scheduled_load_at,l.created_at)>=now()-make_interval(days=>_days))
   and(_state='all' or _state='delivered' and l.status='delivered' or _state='active' and l.status<>'delivered')
   and(coalesce(btrim(_search),'')='' or position(lower(btrim(_search)) in lower(concat_ws(' ',l.load_number,l.destination,v.plate,d.name)))>0
    or exists(select 1 from public.fiscal_documents f where f.tenant_id=_tenant_id and f.load_id=l.id and f.deleted_at is null and position(lower(btrim(_search)) in lower(concat_ws(' ',f.invoice_number,f.recipient,f.recipient_city)))>0))
 ), notes as materialized(
  select l.id load_id,f.id,f.invoice_number,f.recipient,f.recipient_city,f.recipient_state,f.remitter,
   coalesce(f.client_id::text,case when nullif(btrim(f.recipient),'') is not null then lower(concat_ws('|',f.recipient,f.recipient_city)) end,a.dispatch_stop_id::text,f.id::text) client_key,
   coalesce(h.outcome,case when items.complete then 'delivered' else 'pending' end) outcome,h.occurred_at,h.reason
  from selected l join public.fiscal_documents f on f.load_id=l.id and f.tenant_id=_tenant_id
  left join lateral(select x.dispatch_stop_id from public.current_dispatch_stop_documents x join public.dispatch_stops s on s.id=x.dispatch_stop_id and s.tenant_id=_tenant_id join public.dispatch_trips t on t.id=s.dispatch_trip_id and t.tenant_id=_tenant_id and t.status<>'cancelled' where x.tenant_id=_tenant_id and x.load_id=l.id and x.fiscal_document_id=f.id order by x.id limit 1)a on true
  left join lateral(select x.outcome,x.occurred_at,x.reason from public.current_delivery_document_outcomes x where x.tenant_id=_tenant_id and x.load_id=l.id and x.fiscal_document_id=f.id and x.delivery_attempt_id is not distinct from f.current_delivery_attempt_id order by x.recorded_at desc,x.id desc limit 1)h on true
  left join lateral(select bool_and(i.status='delivered') complete from public.current_load_items i where i.tenant_id=_tenant_id and i.load_id=l.id and i.fiscal_document_id=f.id)items on true
  where f.deleted_at is null and f.document_type='inbound' and f.external_history_group_id is null
 ), customers as(
  select load_id,client_key,bool_and(outcome<>'pending') completed from notes group by load_id,client_key
 ), totals as(
  select l.*,(select count(*) from notes n where n.load_id=l.id) note_count,
   (select count(*) from notes n where n.load_id=l.id and n.outcome='delivered') delivered,
   (select count(*) from notes n where n.load_id=l.id and n.outcome='pending') pending,
   (select count(*) from notes n where n.load_id=l.id and n.outcome not in('pending','delivered')) not_delivered,
   (select count(*) from customers c where c.load_id=l.id) delivery_count,
   (select count(*) from customers c where c.load_id=l.id and c.completed) completed_count
  from selected l
 ), page as(select * from totals order by coalesce(scheduled_load_at,created_at) desc,id desc limit 25 offset _page*25)
 select jsonb_build_object('tenant_id',_tenant_id,'actor_id',auth.uid(),'updated_at',statement_timestamp(),'total_count',(select count(*) from totals),
  'summary',(select jsonb_build_object('note_count',coalesce(sum(note_count),0),'delivered',coalesce(sum(delivered),0),'pending',coalesce(sum(pending),0),'not_delivered',coalesce(sum(not_delivered),0),'delivery_count',coalesce(sum(delivery_count),0),'completed_count',coalesce(sum(completed_count),0)) from totals),
  'rows',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('notes',coalesce((select jsonb_agg(to_jsonb(n) order by n.recipient,n.invoice_number,n.id) from notes n where n.load_id=p.id),'[]'::jsonb)) order by coalesce(p.scheduled_load_at,p.created_at) desc,p.id desc) from page p),'[]'::jsonb)) into v_result;
 return v_result;
end;$fn$;
revoke all on function public.operations_delivery_monitor_v1(uuid,text,integer,integer,text) from public,anon,service_role;
grant execute on function public.operations_delivery_monitor_v1(uuid,text,integer,integer,text) to authenticated;

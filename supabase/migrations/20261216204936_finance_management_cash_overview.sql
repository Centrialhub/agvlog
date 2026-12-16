set local lock_timeout='3s';
create function finance_private.management_cash_overview(_tenant uuid,_from date,_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare result jsonb;
begin
 if auth.uid() is null or not coalesce(finance_private.can_access(_tenant),false) then raise exception 'finance_access_denied' using errcode='42501';end if;
 if _from>_to then raise exception 'finance_invalid_filters' using errcode='22023';end if;
 with movements as materialized(
  select m.*,b.name account_name,
   exists(select 1 from public.finance_reconciliation_groups g where g.tenant_id=_tenant and g.bank_account_id=m.bank_account_id and g.direction=m.direction and m.id=any(g.movement_ids)
    and not exists(select 1 from public.finance_reconciliation_reversals r where r.tenant_id=_tenant and r.group_id=g.id)) reconciled,
   exists(select 1 from public.finance_receivable_movement_links l join public.receivables_payments p on p.tenant_id=_tenant and p.id=l.payment_id
    where l.tenant_id=_tenant and l.movement_id=m.id and l.action='receive'
     and not exists(select 1 from public.receivable_payment_reversals r where r.tenant_id=_tenant and r.payment_id=p.id)) receipt_linked
  from public.finance_movements m join public.bank_accounts b on b.tenant_id=_tenant and b.id=m.bank_account_id
  where m.tenant_id=_tenant and(_from is null or m.occurred_on>=_from) and(_to is null or m.occurred_on<=_to)
   and not exists(select 1 from public.finance_movement_voids v where v.tenant_id=_tenant and v.movement_id=m.id)
 ), months as(
  select to_char(occurred_on,'YYYY-MM') as "month",
   coalesce(sum(amount_cents) filter(where direction='in' and nature<>'transfer'),0)::text inflow_cents,
   coalesce(sum(amount_cents) filter(where direction='out' and nature<>'transfer'),0)::text outflow_cents
  from movements group by 1
 ), accounts as(
  select b.id,b.name,b.active,count(m.id) movement_count,
   coalesce(sum(m.amount_cents) filter(where m.direction='in'),0)::text inflow_cents,
   coalesce(sum(m.amount_cents) filter(where m.direction='out'),0)::text outflow_cents,
   count(m.id) filter(where not m.reconciled) unconfirmed_count,
   exists(select 1 from public.finance_account_openings o where o.tenant_id=_tenant and o.bank_account_id=b.id and(_to is null or o.effective_from<=_to)
    and not exists(select 1 from public.finance_account_opening_reversals r where r.tenant_id=_tenant and r.opening_id=o.id)) has_opening
  from public.bank_accounts b left join movements m on m.bank_account_id=b.id where b.tenant_id=_tenant group by b.id,b.name,b.active
 ), recent as(select id,bank_account_id,account_name,direction,nature,amount_cents::text,occurred_on,description,reconciled,receipt_linked from movements order by occurred_on desc,created_at desc,id desc limit 12)
 select jsonb_build_object('version',1,'tenant_id',_tenant,'actor_id',auth.uid(),'from',_from,'to',_to,'captured_at',statement_timestamp(),
  'movement_count',(select count(*) from movements),'unconfirmed_count',(select count(*) from movements where not reconciled),
  'receipt_without_title_count',(select count(*) from movements where direction='in' and nature='receipt' and not receipt_linked),
  'transfer_count',(select count(*) from movements where nature='transfer'),
  'inflow_cents',coalesce((select sum(amount_cents) from movements where direction='in' and nature<>'transfer'),0)::text,
  'outflow_cents',coalesce((select sum(amount_cents) from movements where direction='out' and nature<>'transfer'),0)::text,
  'accounts',coalesce((select jsonb_agg(to_jsonb(a) order by a.active desc,a.name,a.id) from accounts a),'[]'::jsonb),
  'months',coalesce((select jsonb_agg(to_jsonb(m) order by m."month") from months m),'[]'::jsonb),
  'recent',coalesce((select jsonb_agg(to_jsonb(r) order by occurred_on desc,id desc) from recent r),'[]'::jsonb),
  'statement_count',(select count(*) from public.finance_statement_imports s where s.tenant_id=_tenant and(_from is null or s.period_end>=_from) and(_to is null or s.period_start<=_to)),
  'bank_entry_count',(select count(*) from public.finance_bank_entries e where e.tenant_id=_tenant and(_from is null or e.posted_on>=_from) and(_to is null or e.posted_on<=_to)),
  'closed_period_count',(select count(*) from public.finance_account_period_closures c where c.tenant_id=_tenant and(_from is null or c.period_end>=_from) and(_to is null or c.period_end<=_to)
   and not exists(select 1 from public.finance_account_period_reopenings r where r.tenant_id=_tenant and r.closure_id=c.id))) into result;
 return result;
end;$fn$;
revoke all on function finance_private.management_cash_overview(uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function finance_private.management_cash_overview(uuid,date,date) to authenticated;
create function public.get_finance_management_cash_overview(_tenant_id uuid,_from date default null,_to date default null) returns jsonb
language sql stable security invoker set search_path='' as $fn$ select finance_private.management_cash_overview(_tenant_id,_from,_to);$fn$;
revoke all on function public.get_finance_management_cash_overview(uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.get_finance_management_cash_overview(uuid,date,date) to authenticated;

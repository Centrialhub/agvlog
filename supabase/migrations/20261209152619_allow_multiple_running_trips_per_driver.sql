create index if not exists dispatch_trips_running_driver_idx on public.dispatch_trips(tenant_id,driver_id) where driver_id is not null and status in ('in_transit','in_progress');
drop index if exists public.dispatch_trips_one_running_per_driver_idx;

import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';

const count = z.number().int().nonnegative();
const cents = z.string().regex(/^-?\d+$/);
export const operationsOverviewSchema = z.object({
  version: z.literal(1), tenant_id: z.string().guid(), page: count.min(1), page_size: z.literal(30), total_trips: count,
  coverage: z.object({ authorized_cte: count, cte_without_title: count, received_cte_references: count,
    payables_without_trip: count, titles_without_trip: count, shared_titles: count }),
  rows: z.array(z.object({ id: z.string().guid(), status: z.string(), created_at: z.string(),
    driver_name: z.string().nullable(), plate: z.string().nullable(), loads: z.string(),
    title_count: count, shared_title_count: count, receivable_cents: cents, recorded_cost_cents: cents,
    driver_pending_count: count, driver_approved_count: count, payable_count: count,
    settlement_count: count, settlement_needs_review: count })).max(30),
});
export type OperationsOverview = z.infer<typeof operationsOverviewSchema>;
export function parseOperationsOverview(data: unknown, tenant: string, page: number) {
  const result = operationsOverviewSchema.parse(data);
  if (result.tenant_id !== tenant || result.page !== page) throw Error('A visão financeira retornou dados de outra empresa ou página.');
  if (result.coverage.cte_without_title > result.coverage.authorized_cte) throw Error('A cobertura dos CT-es está inconsistente.');
  return result;
}
type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
export async function readOperationsOverview(tenant: string, page: number) {
  const { data, error } = await (supabase.rpc as unknown as Rpc).call(supabase, 'get_finance_operations_overview', { _tenant_id: tenant, _page: page });
  if (error) throw error;
  return parseOperationsOverview(data, tenant, page);
}

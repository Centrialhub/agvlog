import { describe, expect, it, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { parseOperationsOverview } from '@/lib/financial/operationsOverview';
const tenant = '20000000-0000-4000-8000-000000000001';
const response = { version: 1, tenant_id: tenant, page: 1, page_size: 30, total_trips: 0, rows: [],
  coverage: { authorized_cte: 382, cte_without_title: 147, received_cte_references: 2, payables_without_trip: 4, titles_without_trip: 3, shared_titles: 0 } };
describe('operational finance response boundary', () => {
  it('accepts pending integration without pretending every CT-e is booked', () => {
    expect(parseOperationsOverview(response, tenant, 1).coverage.cte_without_title).toBe(147);
  });
  it('rejects foreign-tenant and obsolete-page responses', () => {
    expect(() => parseOperationsOverview({ ...response, tenant_id: '20000000-0000-4000-8000-000000000002' }, tenant, 1)).toThrow('outra empresa');
    expect(() => parseOperationsOverview(response, tenant, 2)).toThrow('outra empresa');
  });
  it('rejects contradictory coverage, malformed money and an overfilled page', () => {
    expect(() => parseOperationsOverview({ ...response, coverage: { ...response.coverage, cte_without_title: 383 } }, tenant, 1)).toThrow();
    expect(() => parseOperationsOverview({ ...response, rows: [{ receivable_cents: 'NaN' }] }, tenant, 1)).toThrow();
    expect(() => parseOperationsOverview({ ...response, rows: Array(31).fill({}) }, tenant, 1)).toThrow();
  });
});

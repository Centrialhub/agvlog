import { createElement, type ReactNode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { usePortalSummary } from '@/hooks/portal/usePortalSummary';
import { usePortalUpcomingDeliveries } from '@/hooks/portal/usePortalUpcomingDeliveries';
import { usePortalAlerts } from '@/hooks/portal/usePortalAlerts';
const mock = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mock.rpc } }));
vi.mock('@/hooks/useTenant', () => ({ useTenant: () => ({ currentTenant: { id: 'tenant-a' } }) }));
afterEach(() => { cleanup(); vi.useRealTimers(); focusManager.setFocused(undefined); vi.clearAllMocks(); });

it.each([
  { name: 'indicadores', useRead: usePortalSummary, initial: { in_transit: 4 }, updated: { in_transit: 1, delivered: 3 }, rpc: 'get_client_portal_summary_v2' },
  { name: 'entregas', useRead: usePortalUpcomingDeliveries, initial: [], updated: [{ fiscal_document_id: 'note-a', public_status: 'in_transit' }], rpc: 'get_client_portal_upcoming_deliveries_v2' },
  { name: 'alertas', useRead: usePortalAlerts, initial: [], updated: [{ related_id: 'event-a', type: 'occurrence', title: 'Nova ocorrência' }], rpc: 'get_client_portal_alerts_v2' },
])('atualiza $name após 30s e suspende consultas periódicas fora de foco', async ({ useRead, initial, updated, rpc }) => {
  vi.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  focusManager.setFocused(true);
  mock.rpc.mockResolvedValue({ data: initial, error: null });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
  const { result } = renderHook(() => {
    const query = useRead({ clientId: 'client-a' });
    return { data: query.data, isSuccess: query.isSuccess };
  }, { wrapper });
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(result.current.isSuccess).toBe(true);
  mock.rpc.mockClear();
  mock.rpc.mockResolvedValue({ data: updated, error: null });
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(mock.rpc).toHaveBeenCalledWith(rpc, expect.objectContaining({ _tenant_id: 'tenant-a', _client_id: 'client-a' }));
  expect(result.current.data).toMatchObject(updated);
  focusManager.setFocused(false);
  mock.rpc.mockClear();
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(mock.rpc).not.toHaveBeenCalled();
  client.clear();
});

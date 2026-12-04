import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, focusManager, onlineManager } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { usePortalSummary } from '@/hooks/portal/usePortalSummary';
import { PortalRefreshStatus } from '@/components/portal/PortalRefreshStatus';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), online: true }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mock.rpc } }));
vi.mock('@/hooks/useTenant', () => ({ useTenant: () => ({ currentTenant: { id: 'tenant-a' } }) }));
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => mock.online }));
afterEach(() => { cleanup(); vi.useRealTimers(); focusManager.setFocused(undefined); onlineManager.setOnline(true); mock.online = true; vi.clearAllMocks(); });

it('revalidates the authorized summary when focus returns and after reconnecting', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let count = 4;
  mock.rpc.mockImplementation(async () => ({ data: { in_transit: count }, error: null }));
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => usePortalSummary({ clientId: 'client-a' }), { wrapper });
  await waitFor(() => expect(result.current.data?.in_transit).toBe(4));
  count = 3;
  act(() => { focusManager.setFocused(false); focusManager.setFocused(true); });
  await waitFor(() => expect(result.current.data?.in_transit).toBe(3));
  count = 2;
  act(() => { onlineManager.setOnline(false); onlineManager.setOnline(true); });
  await waitFor(() => expect(result.current.data?.in_transit).toBe(2));
  expect(mock.rpc).toHaveBeenLastCalledWith('get_client_portal_summary_v2', expect.objectContaining({ _tenant_id: 'tenant-a', _client_id: 'client-a' }));
  client.clear();
});

it('never presents an incomplete or offline refresh as a current complete consultation', () => {
  const source = { dataUpdatedAt: Date.now(), error: new Error('offline') };
  const { rerender } = render(<PortalRefreshStatus sources={[source]} onRefresh={vi.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent('Atualização incompleta');
  mock.online = false;
  rerender(<PortalRefreshStatus sources={[source]} onRefresh={vi.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent('Sem conexão');
  expect(screen.getByRole('button', { name: 'Atualizar painel' })).toBeDisabled();
});

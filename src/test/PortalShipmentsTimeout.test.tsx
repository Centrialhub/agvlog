import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import PortalShipments from '@/pages/portal/PortalShipments';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), failed: true }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mock.rpc } }));
vi.mock('@/hooks/useTenant', () => ({ useTenant: () => ({ currentTenant: { id: 'tenant-a' } }) }));
vi.mock('@/hooks/portal/usePortalClientScope', () => ({ usePortalClientScope: () => ({ selectedClientId: 'client-a' }) }));
vi.mock('@/components/portal/PortalLayout', () => ({ PortalSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); mock.failed = true; });
it('ends a timeout without reporting zero documents and lets a manual retry recover', async () => {
  const client = new QueryClient();
  const abortSignal = vi.fn(async () => mock.failed
    ? { data: null, error: new Error('canceling statement due to statement timeout') }
    : { data: { total: 1, rows: [{ fiscal_document_id: 'note-a', invoice_number: 'NF-TESTE', public_status: 'in_transit' }] }, error: null });
  mock.rpc.mockReturnValue({ abortSignal });
  render(<QueryClientProvider client={client}><MemoryRouter><PortalShipments /></MemoryRouter></QueryClientProvider>);
  await screen.findByText(/Erro ao carregar mercadorias/);
  expect(screen.getByText('Indisponível')).toBeInTheDocument();
  expect(screen.queryByText('0 documento(s)')).not.toBeInTheDocument();
  expect(mock.rpc).toHaveBeenCalledTimes(1);
  expect(abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
  mock.failed = false;
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  await waitFor(() => expect(screen.getByText('1 documento(s)')).toBeInTheDocument());
  expect(screen.queryByText(/Erro ao carregar mercadorias/)).not.toBeInTheDocument();
  expect(mock.rpc).toHaveBeenCalledTimes(2);
  client.clear();
});

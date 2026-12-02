import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OperationsFinancePanel } from '@/components/financial/OperationsFinancePanel';
const mock = vi.hoisted(() => ({ read: vi.fn(), allowed: true }));
vi.mock('@/lib/financial/operationsOverview', () => ({ readOperationsOverview: mock.read }));
vi.mock('@/hooks/useFinanceLedger', () => ({ useFinanceAccess: () => ({ data: mock.allowed, isError: false, isPending: false, isFetching: false }) }));
beforeEach(() => { mock.allowed = true; mock.read.mockReset(); });
afterEach(cleanup);
function mount() { return render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OperationsFinancePanel tenant="tenant" actor="actor" /></QueryClientProvider></MemoryRouter>); }
it('exposes each workflow and distinguishes received references from liabilities', async () => {
  mock.read.mockResolvedValue({ coverage: { authorized_cte: 10, cte_without_title: 2, payables_without_trip: 3, titles_without_trip: 1, received_cte_references: 4, shared_titles: 1 }, rows: [], total_trips: 0, page_size: 30 });
  mount();
  expect(await screen.findByText('CT-es sem título vinculado')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '1. Conferir CT-es e NFS-es' })).toHaveAttribute('href', '/financial/fiscal-queue');
  expect(screen.getByText(/referência de subcontratação sozinha não gera dívida/)).toBeInTheDocument();
  expect(screen.getByText(/fora dos totais por viagem até a conferência/)).toBeInTheDocument();
});
it('does not query or expose operational finance for a denied profile', async () => {
  mock.allowed = false; mount();
  expect(screen.getByRole('alert')).toHaveTextContent('não possui acesso financeiro');
  await waitFor(() => expect(mock.read).not.toHaveBeenCalled());
});
it('shows a failed read instead of fabricated empty totals', async () => {
  mock.read.mockRejectedValue(Error('finance_cost_needs_review')); mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível conferir');
  expect(screen.queryByText('Nenhuma viagem registrada nesta empresa.')).not.toBeInTheDocument();
});

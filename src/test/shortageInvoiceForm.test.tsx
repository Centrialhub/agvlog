import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import MerchandiseShortages from '@/pages/MerchandiseShortages';

const m = vi.hoisted(() => ({ tenant: 'tenant-a', data: [] as unknown[], eq: vi.fn(), create: vi.fn().mockResolvedValue('case-a'),
  deferred: null as null | (() => Promise<{ data: unknown[]; error: null }>) }));
vi.mock('@/hooks/useAlertStore', () => ({ useScopedAlerts: () => ({ promptAction: vi.fn() }) }));
vi.mock('@/hooks/useTenant', () => ({ useTenant: () => ({ currentTenant: { id: m.tenant, name: 'AGV QA' } }) }));
vi.mock('@/hooks/useSonnerToast', () => ({ useSonnerToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/hooks/useCompanyProfile', () => ({ useCompanyProfile: () => ({ data: null }) }));
vi.mock('@/hooks/useDrivers', () => ({ useDrivers: () => ({ data: [] }) }));
vi.mock('@/hooks/useClients', () => ({ useClients: () => ({ data: [] }) }));
vi.mock('@/components/operational-events/DriverOccurrenceInbox', () => ({ DriverOccurrenceInbox: () => null }));
vi.mock('@/hooks/useMerchandiseShortages', () => ({
  useShortageCases: () => ({ data: [] }), useShortageReportRows: () => ({ rows: [], cases: [] }), useImportBatches: () => ({ data: [] }),
  useCreateShortageCase: () => ({ isPending: false, mutateAsync: m.create }), useUpdateShortageStatus: () => ({ isPending: false }),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => {
  const q = { select: () => q, eq: (k: string, v: string) => { m.eq(k, v); return q; }, is: () => q, neq: () => q,
    order: () => q, limit: () => q, abortSignal: async () => m.deferred ? m.deferred() : ({ data: m.data, error: null }) }; return q;
} } }));
const note = (id: string, customer: string) => ({ id, invoice_number: '646556', client_id: `client-${id}`, load_id: `load-${id}`,
  recipient: customer, clients: { company_name: customer }, remitter: 'Fornecedor QA', recipient_city: 'Cidade QA', recipient_state: 'MG',
  loads: { load_number: '1050', driver_id: 'driver-qa', drivers: { name: 'Motorista QA' }, vehicles: { plate: 'ABC1D23' } },
  delivery_meta: { invoice_products: { version: 1, items: [
    { line: 1, code: 'A', description: 'Produto escolhido', quantity: 10, unit: 'CX', total: 100 },
    { line: 2, code: 'B', description: 'Produto intacto', quantity: 5, unit: 'UN', total: 100 },
  ] } }, product_summary: 'Resumo QA' });
function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = render(<QueryClientProvider client={client}><MerchandiseShortages /></QueryClientProvider>);
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Nova Falta' }), { button: 0, ctrlKey: false });
  return { ...view, client };
}
afterEach(() => { cleanup(); m.tenant = 'tenant-a'; m.data = []; m.deferred = null; vi.clearAllMocks(); });

it('automatically fills a unique NF and submits only selected products with entered missing quantities and document links', async () => {
  m.data = [note('doc-a', 'Cliente correto')]; const { client } = setup();
  fireEvent.change(screen.getByLabelText('Número da nota fiscal'), { target: { value: '646556' } });
  const selector = await screen.findByRole('checkbox', { name: 'Selecionar item 1: Produto escolhido' });
  expect(screen.getByDisplayValue('Cliente correto')).toBeInTheDocument();
  expect(screen.getByDisplayValue('Motorista QA')).toBeInTheDocument();
  expect(screen.getByDisplayValue('1050')).toBeInTheDocument();
  fireEvent.click(selector);
  const save = screen.getByRole('button', { name: 'Salvar em apuração' }); expect(save).toBeDisabled();
  const quantity = screen.getByLabelText('Quantidade faltante do item 1');
  fireEvent.change(quantity, { target: { value: '1 CX com 6' } }); expect(save).toBeDisabled();
  fireEvent.change(quantity, { target: { value: '11' } }); expect(save).toBeDisabled();
  fireEvent.change(quantity, { target: { value: '2' } }); expect(save).toBeEnabled();
  fireEvent.click(save);
  await waitFor(() => expect(m.create).toHaveBeenCalledTimes(1));
  expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ fiscal_document_id: 'doc-a', customer_id: 'client-doc-a', load_id: 'load-doc-a',
    invoice_number: '646556', customer_name_snapshot: 'Cliente correto', driver_id: 'driver-qa',
    items: [{ product_code: 'A', product_description: 'Produto escolhido', unit: 'CX', unit_cost: 10, quantity: 2, quantity_text: '2', total_amount: 20 }] }));
  expect(m.eq).toHaveBeenCalledWith('tenant_id', 'tenant-a');
  await waitFor(() => expect(screen.getByLabelText('Número da nota fiscal')).toHaveValue('')); client.clear();
});

it('requires choice for repeated NF numbers and clears the previous customer/items when NF or company changes', async () => {
  m.data = [note('doc-a', 'Cliente A'), note('doc-b', 'Cliente B')]; const { rerender, client } = setup();
  fireEvent.change(screen.getByLabelText('Número da nota fiscal'), { target: { value: '646556' } });
  const choice = await screen.findByRole('button', { name: /Cliente B/ });
  expect(screen.queryByRole('checkbox', { name: /Selecionar item/ })).not.toBeInTheDocument();
  fireEvent.click(choice); fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar item 1: Produto escolhido' }));
  fireEvent.change(screen.getByLabelText('Número da nota fiscal'), { target: { value: '7' } });
  expect(screen.queryByDisplayValue('Cliente B')).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue('Produto escolhido')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Salvar em apuração' })).toBeDisabled();
  m.tenant = 'tenant-b'; rerender(<QueryClientProvider client={client}><MerchandiseShortages /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByLabelText('Número da nota fiscal')).toHaveValue('')); client.clear();
});

it('ignores an old request finishing after another NF has been selected', async () => {
  let finish!: (result: { data: unknown[]; error: null }) => void;
  m.deferred = () => new Promise(resolve => { finish = resolve; }); const { client } = setup();
  fireEvent.change(screen.getByLabelText('Número da nota fiscal'), { target: { value: '123' } });
  await waitFor(() => expect(m.eq).toHaveBeenCalledWith('invoice_number', '123'));
  m.deferred = null; m.data = [note('doc-b', 'Cliente atual')];
  fireEvent.change(screen.getByLabelText('Número da nota fiscal'), { target: { value: '646556' } });
  await screen.findByDisplayValue('Cliente atual');
  await act(async () => { finish({ data: [{ ...note('old', 'Cliente obsoleto'), invoice_number: '123' }], error: null }); });
  await waitFor(() => expect(screen.getByDisplayValue('Cliente atual')).toBeInTheDocument());
  expect(screen.queryByDisplayValue('Cliente obsoleto')).not.toBeInTheDocument(); client.clear();
});

it('keeps manual entry available for a legacy note without inventing structured products', async () => {
  m.data = [{ ...note('legacy', 'Cliente legado'), delivery_meta: {}, product_summary: 'Resumo, sem separação segura' }];
  const { client } = setup(); fireEvent.change(screen.getByLabelText('Número da nota fiscal'), { target: { value: '646556' } });
  await screen.findByText(/Esta nota não possui itens detalhados/);
  expect(screen.queryByRole('checkbox', { name: /Selecionar item/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Produto faltante 1'), { target: { value: 'Produto conferido' } });
  fireEvent.change(screen.getByLabelText('Quantidade faltante do item 1'), { target: { value: '1' } });
  expect(screen.getByRole('button', { name: 'Salvar em apuração' })).toBeEnabled(); client.clear();
});

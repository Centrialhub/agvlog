import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { OccurrenceInvoiceLookup, type OccurrenceInvoice } from '@/components/operational-events/OccurrenceInvoiceLookup';
const m = vi.hoisted(() => ({ eq: vi.fn(), error: false, data: [] as unknown[], selected: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => {
 const q = { select: () => q, eq: (key: string, value: string) => { m.eq(key, value); return q; }, is: () => q, neq: () => q, order: () => q, limit: () => q,
 abortSignal: async () => ({ data: m.data, error: m.error ? new Error('unavailable') : null }) }; return q;
} } }));
function Harness() { const [value, setValue] = useState<OccurrenceInvoice | null>(null); return <OccurrenceInvoiceLookup tenantId="tenant-a" value={value} onChange={note => { m.selected(note); setValue(note); }} />; }
function setup() { const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>); return client; }
function search() { fireEvent.change(screen.getByLabelText('Número da nota fiscal'), { target: { value: '123' } }); fireEvent.click(screen.getByRole('button', { name: 'Buscar NF' })); }
afterEach(() => { cleanup(); vi.clearAllMocks(); m.data = []; m.error = false; });
it('requires explicit disambiguation and loads the selected invoice products, recipient and load', async () => {
 m.data = [1, 2].map(n => ({ id: `doc-${n}`, invoice_number: '123', client_id: `client-${n}`, load_id: `load-${n}`, remitter: `Fornecedor ${n}`, recipient: `Cliente ${n}`, clients: null, loads: { load_number: `100${n}`, driver_id: null, drivers: null }, product_summary: 'Resumo antigo', delivery_meta: { invoice_products: { items: [{ description: `Produto ${n}`, quantity: 3, unit: 'CX' }] } } }));
 const client = setup(); search();
 const choice = await screen.findByRole('button', { name: /Fornecedor 2/ });
 expect(m.selected).not.toHaveBeenCalledWith(expect.objectContaining({ id: expect.any(String) }));
 fireEvent.click(choice); expect(screen.getByText('Produto 2 — 3 CX')).toBeInTheDocument(); expect(screen.queryByText('Produto 1 — 3 CX')).not.toBeInTheDocument();
 expect(m.selected).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'doc-2', client_id: 'client-2', load_id: 'load-2' }));
 expect(m.eq).toHaveBeenCalledWith('tenant_id', 'tenant-a'); expect(m.eq).toHaveBeenCalledWith('invoice_number', '123');
 fireEvent.change(screen.getByLabelText('Número da nota fiscal'), { target: { value: '456' } });
 expect(m.selected).toHaveBeenLastCalledWith(null); expect(screen.queryByLabelText('Dados da nota selecionada')).not.toBeInTheDocument(); client.clear();
});
it('distinguishes no results from search failure and supports retry', async () => {
 const client = setup(); search(); await screen.findByText('Nenhuma nota disponível com esse número.');
 client.clear(); cleanup(); m.error = true; const other = setup(); search(); await screen.findByRole('alert');
 expect(screen.queryByText('Nenhuma nota disponível com esse número.')).not.toBeInTheDocument(); m.error = false;
 fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' })); await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument()); other.clear();
});

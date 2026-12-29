import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Json } from '@/integrations/supabase/types';

export type OccurrenceInvoice = {
  id: string; invoice_number: string | null; client_id: string | null; load_id: string | null;
  recipient: string | null; remitter: string | null; product_summary: string | null; delivery_meta: Json;
  clients: { company_name: string } | null;
  recipient_city?: string | null; recipient_state?: string | null;
  loads: { load_number: string; driver_id: string | null; drivers: { name: string } | null; vehicles?: { plate: string } | null } | null;
};

function products(meta: Json) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return [];
  const source = meta.invoice_products;
  if (!source || typeof source !== 'object' || Array.isArray(source) || !Array.isArray(source.items)) return [];
  return source.items.flatMap(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.description !== 'string') return [];
    return [{ description: item.description, quantity: typeof item.quantity === 'number' ? item.quantity : null,
      unit: typeof item.unit === 'string' ? item.unit : '' }];
  });
}

export function OccurrenceInvoiceLookup({ tenantId, value, onChange, disabled = false, automatic = false, showProducts = true, onNumberChange, onBusyChange }: {
  tenantId: string; value: OccurrenceInvoice | null; onChange: (invoice: OccurrenceInvoice | null) => void; disabled?: boolean;
  automatic?: boolean; showProducts?: boolean; onNumberChange?: (number: string) => void; onBusyChange?: (busy: boolean) => void;
}) {
  const [number, setNumber] = useState(value?.invoice_number || '');
  const [search, setSearch] = useState('');
  const autoSelected = useRef('');
  useEffect(() => {
    if (!automatic || disabled) return;
    const timer = setTimeout(() => { if (/^\d{1,20}$/.test(number.trim())) setSearch(number.trim()); }, 350);
    return () => clearTimeout(timer);
  }, [automatic, disabled, number]);
  const query = useQuery({
    queryKey: ['occurrence-invoice-lookup', tenantId, search],
    enabled: !!tenantId && !!search && search === number.trim() && !disabled,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from('fiscal_documents')
        .select('id, invoice_number, client_id, load_id, recipient, recipient_city, recipient_state, remitter, product_summary, delivery_meta, clients!fiscal_documents_client_id_fkey(company_name), loads!fiscal_documents_load_id_fkey(load_number, driver_id, drivers(name), vehicles(plate))')
        .eq('tenant_id', tenantId).eq('document_type', 'inbound').eq('invoice_number', search)
        .is('deleted_at', null).neq('status', 'deleted').order('created_at', { ascending: false }).limit(21).abortSignal(signal);
      if (error) throw error;
      return data as OccurrenceInvoice[];
    },
  });
  useEffect(() => { onBusyChange?.(query.isFetching); }, [onBusyChange, query.isFetching]);
  useEffect(() => {
    if (!automatic || disabled || value || query.isFetching || !query.isSuccess || search !== number.trim() || query.data?.length !== 1) return;
    const key = `${tenantId}:${search}:${query.dataUpdatedAt}`;
    if (autoSelected.current === key) return;
    autoSelected.current = key; onChange(query.data[0]);
  }, [automatic, disabled, value, query.isFetching, query.isSuccess, query.data, query.dataUpdatedAt, search, number, tenantId, onChange]);
  const items = value ? products(value.delivery_meta) : [];
  const find = () => { if (/^\d{1,20}$/.test(number.trim())) setSearch(number.trim()); };
  return <section className="space-y-2 rounded-md border p-3">
    <Label htmlFor="occurrence-invoice-number">Número da nota fiscal</Label>
    <div className="flex gap-2">
      <Input id="occurrence-invoice-number" inputMode="numeric" placeholder="Digite o número da NF" value={number} disabled={disabled}
        onChange={e => { setNumber(e.target.value); setSearch(''); autoSelected.current = ''; onChange(null); onNumberChange?.(e.target.value); }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} />
      <Button type="button" variant="outline" onClick={find} disabled={disabled || !/^\d{1,20}$/.test(number.trim()) || query.isFetching}>Buscar NF</Button>
    </div>
    <p className="text-xs text-muted-foreground">{automatic ? 'Digite a NF para preencher os dados. Se houver notas com o mesmo número, escolha o fornecedor e o cliente corretos.' : 'Busque e selecione a nota para preencher os dados da ocorrência.'}</p>
    {query.isFetching && <p role="status">Buscando nota...</p>}
    {query.isError && <div role="alert">Não foi possível buscar a nota. <Button type="button" variant="link" onClick={() => void query.refetch()}>Tentar novamente</Button></div>}
    {!!search && !query.isFetching && query.isSuccess && !query.data.length && <p role="status">Nenhuma nota disponível com esse número.</p>}
    {!value && !!search && query.data && <div className="max-h-44 overflow-y-auto space-y-2">
      {query.data.slice(0, 20).map(note => <Button type="button" variant="outline" className="h-auto w-full whitespace-normal text-left justify-start" key={note.id} disabled={disabled || query.isFetching} onClick={() => onChange(note)}>
        <span>NF {note.invoice_number} · {note.remitter || 'Fornecedor não informado'}<br />
          {note.clients?.company_name || note.recipient || 'Cliente não informado'} · Carga {note.loads?.load_number || 'sem carga'}</span>
      </Button>)}
      {query.data.length > 20 && <p role="status">Mais de 20 notas encontradas. Confira fornecedor, cliente e carga antes de selecionar.</p>}
    </div>}
    {value && <div className="space-y-2 text-sm" aria-label="Dados da nota selecionada">
      <p><strong>NF:</strong> {value.invoice_number}</p>
      <p><strong>Cliente:</strong> {value.clients?.company_name || value.recipient || 'Não informado'}</p>
      <p><strong>Fornecedor:</strong> {value.remitter || 'Não informado'}</p>
      <p><strong>Carga:</strong> {value.loads?.load_number || 'Sem carga'}</p>
      {showProducts ? <div><strong>Mercadorias da nota:</strong><div className="max-h-40 overflow-y-auto">
        {items.length ? <ul className="list-disc pl-5">{items.map((item, index) => <li key={index}>{item.description}{item.quantity !== null ? ` — ${item.quantity.toLocaleString('pt-BR')} ${item.unit}` : ''}</li>)}</ul>
          : <p>{value.product_summary || 'Mercadorias não informadas nesta nota.'}</p>}
      </div></div> : value.product_summary ? <p><strong>Resumo da nota:</strong> {value.product_summary}</p> : null}
      <Button type="button" variant="link" disabled={disabled} onClick={() => onChange(null)}>Trocar nota</Button>
    </div>}
  </section>;
}

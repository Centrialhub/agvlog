import { useEffect, useState } from 'react';
import { useDriverLoadHistory } from '@/hooks/useDriverLoadHistory';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { LOAD_STATUS_LABELS } from '@/lib/status/loadStatus';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Props = {
  driverId?: string;
  tripId?: string;
  loadNumber?: string;
  automatic?: boolean;
  disabled?: boolean;
  online: boolean;
  onSelect: (tripId: string) => void;
  onCompleted?: () => void;
};

export function DriverDeliveryLoadSelector({ driverId, tripId, loadNumber, automatic, disabled, online, onSelect, onCompleted }: Props) {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const history = useDriverLoadHistory({ driverId, search: debouncedSearch, status: null });
  const completed=!!tripId&&!!history.hiddenTripIds?.has(tripId);
  useEffect(()=>{if(completed&&!disabled&&online)onCompleted?.();},[completed,disabled,online,onCompleted]);
  const loads = history.isError ? [] : history.data?.items ?? [];
  const options = loads.flatMap(load => load.dispatch_trip_loads.map(link => ({
    key: `${load.id}:${link.dispatch_trip_id}`, tripId: link.dispatch_trip_id,
    label: `Carga ${load.load_number} · ${LOAD_STATUS_LABELS[load.status]}${load.destination ? ` · ${load.destination}` : ''}`,
  })));
  const selectedVisible = options.some(option => option.tripId === tripId);
  return <section aria-label="Selecionar carga para dar baixa" className="space-y-2 rounded-xl border bg-card p-3">
    <label className="block text-sm font-semibold" htmlFor="delivery-load-selector">Carga para dar baixa</label>
    <Input aria-label="Buscar carga para dar baixa" placeholder="Buscar por carga, destino ou placa" value={search}
      disabled={disabled || !online} onChange={event => setSearch(event.target.value)} />
    <select id="delivery-load-selector" className="min-h-11 w-full rounded-md border bg-background p-2 text-sm"
      value={automatic ? '' : tripId ?? ''} disabled={disabled || !online || !driverId || history.isLoading}
      onChange={event => { if (!event.target.value || options.some(option => option.tripId === event.target.value)) onSelect(event.target.value); }}>
      <option value="">Carga atual{automatic && loadNumber ? ` · ${loadNumber}` : ' (automático)'}</option>
      {tripId && !selectedVisible && <option value={tripId}>Carga {loadNumber || 'selecionada'}</option>}
      {options.map(option => <option key={option.key} value={option.tripId}>{option.label}</option>)}
    </select>
    <p className="text-xs text-muted-foreground">Escolha suas cargas e pendências anteriores. Concluídas sem pendências ficam registradas no painel administrativo.</p>
    {!online && <p role="status" className="text-xs">Conecte-se para trocar de carga. Os registros desta carga continuam disponíveis no aparelho.</p>}
    {history.isLoading && <p role="status" className="text-xs">Carregando suas cargas...</p>}
    {history.isError && <div role="alert" className="text-sm">Não foi possível listar suas cargas.
      <Button variant="ghost" size="sm" onClick={() => void history.refetch()}>Tentar carregar cargas novamente</Button></div>}
    {history.hasNextPage && <Button variant="outline" size="sm" disabled={disabled || !online || history.isFetchingNextPage}
      onClick={() => void history.fetchNextPage()}>Carregar mais cargas</Button>}
    {!history.isLoading && !history.isError && online && !options.length && <p className="text-xs">Nenhuma viagem encontrada neste filtro. Cargas ainda não despachadas ficam em Minhas Cargas.</p>}
  </section>;
}

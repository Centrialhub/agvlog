import { filterWholeLoadInvoices, summarizeMovementInvoice, uniqueMovementInvoices } from '@/lib/loads/movementInvoices';
import { useState, useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLoadsPage, Load } from '@/hooks/useLoads';
import { useLoadItems, LoadItem } from '@/hooks/useLoadItems';
import { useVehicles, type Vehicle } from '@/hooks/useVehicles';
import { useMoveLoadItems } from '@/hooks/useMoveLoadItems';
import { useLoadReplanning } from '@/hooks/useLoadReplanning';
import { LoadReplanningPanel } from '@/components/loads/LoadReplanningPanel';
import { useTenant } from '@/hooks/useTenant';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectGroup, SelectLabel } from '@/components/ui/select';
import { ArrowRightLeft, Truck, Package, AlertTriangle, CheckCircle, ChevronRight, History, X, ExternalLink, Route as RouteIcon, Search, CheckSquare, Square } from 'lucide-react';
import { useSonnerToast } from '@/hooks/useSonnerToast';
import { supabase } from '@/integrations/supabase/client';
import { Link } from 'react-router-dom';
import { normalizeCity } from '@/lib/utils/normalizeCity';
import { getErrorMessage } from '@/lib/errors';
import { fetchAllPostgrestPages } from '@/lib/supabase/fetchAllPages';
import { assertReallocationCapacity } from '@/lib/loads/reallocationCapacity';
import { selectLoadItemFiscalDocument } from '@/lib/loads/loadItemRelations';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';

const REALLOCATION_FILTER_CHUNK = 100;
const REALLOCATION_LOAD_PAGE_SIZE = 100;
const REALLOCATION_ACTIVE_STATUSES = ['planned', 'assembling', 'ready', 'loading', 'loaded', 'divergent'];

type FilterField = 'all' | 'remitter' | 'recipient' | 'city' | 'invoice';

type FiscalDetails = NonNullable<LoadItem['fiscal_documents']>;

function fiscalDetails(value: unknown): FiscalDetails | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === 'object' && candidate !== null ? candidate as FiscalDetails : null;
}

function LoadColumn({ load, items, isLoading, vehicles, selectedItems, onToggleItem, onSelectMany, isTarget }: {
  load: Load;
  items: LoadItem[];
  isLoading: boolean;
  vehicles: Vehicle[];
  selectedItems: Set<string>;
  onToggleItem: (id: string) => void;
  onSelectMany?: (ids: string[], checked: boolean) => void;
  isTarget?: boolean;
}) {
  const vehicle = vehicles.find(v => v.id === load.vehicle_id);
  const maxPallets = vehicle?.max_pallets || 0;
  const maxWeight = vehicle?.max_weight_kg || 0;
  const currentPallets = items.reduce((s, i) => s + (i.pallet_count || 0), 0);
  const currentWeight = items.reduce((s, i) => s + (i.weight_kg || 0), 0);
  const palletPct = maxPallets > 0 ? Math.round((currentPallets / maxPallets) * 100) : 0;
  const weightPct = maxWeight > 0 ? Math.round((currentWeight / maxWeight) * 100) : 0;
  const isOverPallet = palletPct > 100;
  const isOverWeight = weightPct > 100;

  const [search, setSearch] = useState('');
  const [field, setField] = useState<FilterField>('all');

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return filterWholeLoadInvoices(items, i => {
      const fd = fiscalDetails(i.fiscal_documents);
      const desc = (i.item_description || '').toLowerCase();
      const remitter = (fd?.remitter || '').toLowerCase();
      const recipient = (fd?.recipient || '').toLowerCase();
      const city = (fd?.recipient_city || '').toLowerCase();
      const invoice = (fd?.invoice_number || '').toLowerCase();
      switch (field) {
        case 'remitter': return remitter.includes(q);
        case 'recipient': return recipient.includes(q);
        case 'city': return city.includes(q);
        case 'invoice': return invoice.includes(q);
        default:
          return desc.includes(q) || remitter.includes(q) || recipient.includes(q) || city.includes(q) || invoice.includes(q);
      }
    });
  }, [items, search, field]);

  const filteredIds = useMemo(() => filteredItems.map(i => i.id), [filteredItems]);
  const allFilteredSelected = filteredIds.length > 0 && filteredIds.every(id => selectedItems.has(id));
  const canSelect = !isTarget && !!onSelectMany;

  // Aggregate recipients (client) and cities present in this load so the operator
  // can quickly identify who the load is for — the load_number alone is not enough.
  const recipientsSummary = useMemo(() => {
    // Agrega por chave normalizada (case/acento invariante), mas mantém o rótulo original mais frequente.
    const bump = (m: Map<string, { label: string; count: number }>, label: string) => {
      const key = normalizeCity(label);
      if (!key) return;
      const cur = m.get(key);
      if (cur) cur.count += 1;
      else m.set(key, { label: label.trim(), count: 1 });
    };
    const recipients = new Map<string, { label: string; count: number }>();
    const cities = new Map<string, { label: string; count: number }>();
    const remitters = new Map<string, { label: string; count: number }>();
    for (const i of uniqueMovementInvoices(items)) {
      const fd = fiscalDetails(i.fiscal_documents);
      const rec = (fd?.recipient || '').trim();
      const city = (fd?.recipient_city || '').trim();
      const state = (fd?.recipient_state || '').trim();
      const rem = (fd?.remitter || '').trim();
      if (rec) bump(recipients, rec);
      if (city) bump(cities, state ? `${city}/${state}` : city);
      if (rem) bump(remitters, rem);
    }
    const sortDesc = (m: Map<string, { label: string; count: number }>): Array<[string, number]> =>
      Array.from(m.values())
        .sort((a, b) => b.count - a.count)
        .map(v => [v.label, v.count] as [string, number]);
    return { recipients: sortDesc(recipients), cities: sortDesc(cities), remitters: sortDesc(remitters) };
  }, [items]);

  return (
    <Card className={`flex flex-col h-full min-w-0 ${isTarget ? 'ring-2 ring-primary/30' : ''}`}>
      <CardHeader className="pb-3 space-y-2 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <CardTitle className="text-sm font-bold truncate flex items-center gap-2">
              <Package className="h-4 w-4 text-primary shrink-0" />
              Carga {load.load_number}
            </CardTitle>
            <div className="flex items-center gap-1.5 mt-1">
              <Badge variant="outline" className="text-[10px] bg-background/50 border-primary/20 max-w-[200px] truncate py-0 h-5" title={load.destination || 'Sem destino'}>
                <RouteIcon className="h-2.5 w-2.5 mr-1 text-primary/70" />
                {load.destination || 'Sem destino'}
              </Badge>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Link to={`/loads/${load.id}`}>
              <Button size="sm" variant="outline" className="h-7 px-2 gap-1 text-[10px] border-primary/20 hover:bg-primary/5" title="Abrir carga para fechar/emitir CT-e">
                <ExternalLink className="h-3 w-3" />
                Abrir
              </Button>
            </Link>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <Truck className="h-3 w-3" />
          {vehicle ? (
            <span>{vehicle.plate} ({maxPallets}p / {maxWeight}kg)</span>
          ) : (
            <span className="text-warning">Sem veículo</span>
          )}
        </div>
        {(recipientsSummary.remitters.length > 0 || recipientsSummary.recipients.length > 0 || recipientsSummary.cities.length > 0) && (
          <div className="space-y-1 rounded-md bg-muted/40 border border-border/60 p-1.5">
            {(recipientsSummary.remitters.length > 0 || recipientsSummary.recipients.length > 0) && (
              <div className="flex flex-col gap-1">
                <div className="flex items-start gap-1.5 min-w-0 overflow-hidden">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground shrink-0 mt-0.5">
                    Rem.
                  </span>
                  <div className="flex flex-wrap gap-1 items-center min-w-0 overflow-hidden">
                    {recipientsSummary.remitters.slice(0, 3).map(([name, n]) => {
                      const clientName = items.find(i => i.fiscal_documents?.remitter === name)?.orders?.clients?.company_name;
                      return (
                        <Badge
                          key={name}
                          variant="outline"
                          className="text-[9px] font-normal border-primary/20 bg-primary/5 text-primary max-w-[80px] py-0 h-4 px-1"
                          title={clientName ? `${clientName} (${name})` : name}
                        >
                          <span className="truncate">{clientName || name}</span>
                          <span className="ml-0.5 opacity-70 shrink-0 text-[8px]">·{n}</span>
                        </Badge>
                      );
                    })}
                    {recipientsSummary.remitters.length > 3 && (
                      <Badge variant="outline" className="text-[9px] font-normal shrink-0 py-0 h-4">
                        +{recipientsSummary.remitters.length - 3}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex items-start gap-1.5 min-w-0 overflow-hidden">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground shrink-0 mt-0.5">
                    Dest.
                  </span>
                  <div className="flex flex-wrap gap-1 items-center min-w-0 overflow-hidden">
                    {recipientsSummary.recipients.slice(0, 4).map(([name, n]) => (
                      <Badge
                        key={name}
                        variant="secondary"
                        className="text-[9px] font-normal max-w-[80px] py-0 h-4 px-1"
                        title={name}
                      >
                        <span className="truncate">{name}</span>
                        <span className="ml-0.5 text-muted-foreground shrink-0 text-[8px]">·{n}</span>
                      </Badge>
                    ))}
                    {recipientsSummary.recipients.length > 4 && (
                      <Badge variant="outline" className="text-[9px] font-normal shrink-0 py-0 h-4">
                        +{recipientsSummary.recipients.length - 4}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            )}
            {recipientsSummary.cities.length > 0 && (
              <div className="flex items-start gap-1.5 min-w-0 overflow-hidden">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground shrink-0 mt-0.5">
                  Cid.
                </span>
                <div className="flex flex-wrap gap-1 min-w-0 overflow-hidden">
                  {recipientsSummary.cities.slice(0, 5).map(([label, n]) => (
                    <Badge key={label} variant="outline" className="text-[9px] font-normal max-w-[70px] py-0 h-4 px-1">
                      <span className="truncate">{label}</span>
                      <span className="ml-0.5 text-muted-foreground shrink-0 text-[8px]">·{n}</span>
                    </Badge>
                  ))}
                  {recipientsSummary.cities.length > 5 && (
                    <Badge variant="outline" className="text-[9px] font-normal shrink-0 py-0 h-4">
                      +{recipientsSummary.cities.length - 5}
                    </Badge>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        {maxPallets > 0 && (
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] w-12">Paletes</span>
              <Progress aria-label="Ocupação de paletes" aria-valuetext={`${palletPct}%`} value={Math.min(palletPct, 100)} className={`h-1.5 flex-1 ${isOverPallet ? '[&>div]:bg-destructive' : ''}`} />
              <span className={`text-[10px] font-medium w-10 text-right ${isOverPallet ? 'text-destructive' : ''}`}>
                {currentPallets}/{maxPallets}
              </span>
            </div>
            {maxWeight > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[10px] w-12">Peso</span>
                <Progress aria-label="Ocupação de peso" aria-valuetext={`${weightPct}%`} value={Math.min(weightPct, 100)} className={`h-1.5 flex-1 ${isOverWeight ? '[&>div]:bg-destructive' : ''}`} />
                <span className={`text-[10px] font-medium w-10 text-right ${isOverWeight ? 'text-destructive' : ''}`}>
                  {currentWeight.toLocaleString('pt-BR')}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Search + filter */}
        <div className="flex gap-1.5 pt-1">
          <Select value={field} onValueChange={(v) => setField(v as FilterField)}>
            <SelectTrigger className="h-7 w-[110px] text-[10px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">Tudo</SelectItem>
              <SelectItem value="remitter" className="text-xs">Remetente</SelectItem>
              <SelectItem value="recipient" className="text-xs">Destinatário</SelectItem>
              <SelectItem value="city" className="text-xs">Cidade</SelectItem>
              <SelectItem value="invoice" className="text-xs">Nº NF</SelectItem>
            </SelectContent>
          </Select>
          <div className="relative flex-1">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar..."
              className="h-7 pl-7 text-xs"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {canSelect && (
          <div className="flex items-center justify-between text-[10px] pt-0.5">
            <button
              onClick={() => onSelectMany!(filteredIds, !allFilteredSelected)}
              disabled={filteredIds.length === 0}
              className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground disabled:opacity-40"
            >
              {allFilteredSelected
                ? <CheckSquare className="h-3.5 w-3.5 text-primary" />
                : <Square className="h-3.5 w-3.5" />}
              {allFilteredSelected ? 'Desmarcar' : 'Marcar'} {search ? `notas filtradas (${uniqueMovementInvoices(filteredItems).length})` : `todas as notas (${uniqueMovementInvoices(filteredItems).length})`}
            </button>
            <span className="text-muted-foreground">
              {uniqueMovementInvoices(filteredItems).length} de {uniqueMovementInvoices(items).length} nota(s)
            </span>
          </div>
        )}
      </CardHeader>
      <CardContent className="p-2 space-y-2 flex-1 overflow-y-auto min-h-0 bg-muted/5">
        {isLoading ? (
          <div className="py-8 text-center">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent mx-auto mb-2" />
            <p className="text-[10px] text-muted-foreground">Carregando itens...</p>
          </div>
        ) : (items && items.length === 0) ? (
          <p className="text-xs text-muted-foreground text-center py-4">
            Nenhum item nesta carga
          </p>
        ) : filteredItems.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">
            Nenhum item encontrado no filtro
          </p>
        ) : (
          (() => {
            // Agrupar por nota fiscal (invoice_number)
            const grouped = filteredItems.reduce((acc, item) => {
              const fd = fiscalDetails(item.fiscal_documents);
              const invoice = fd?.invoice_number;
              const orderNum = item.orders?.order_number;
              const key = item.fiscal_document_id ? `INV-${item.fiscal_document_id}` : (orderNum ? `ORD-${orderNum}` : `ID-${item.id}`);
              
              if (!acc[key]) acc[key] = { items: [], totalValue: 0, invoice: invoice ?? null, countedDocuments: new Set<string>() };
              acc[key].items.push(item);
              const documentId = item.fiscal_document_id;
              if (documentId && !acc[key].countedDocuments.has(documentId)) {
                acc[key].totalValue += (fd?.value || 0);
                acc[key].countedDocuments.add(documentId);
              }
              return acc;
            }, {} as Record<string, { items: LoadItem[], totalValue: number, invoice: string | null, countedDocuments: Set<string> }>);

            return Object.entries(grouped).map(([key, group]) => {
              const allSelected = group.items.every(i => selectedItems.has(i.id));

              return (
                <div key={key} className="space-y-1 border rounded-md p-1.5 bg-muted/20">
                  <div className="flex items-center justify-between px-1 mb-1">
                    <div className="flex items-center gap-2">
                      {canSelect && (
                        <button 
                          onClick={() => onSelectMany?.(group.items.map(i => i.id), !allSelected)}
                          className="text-muted-foreground hover:text-primary transition-colors"
                        >
                          {allSelected ? <CheckSquare className="h-3.5 w-3.5 text-primary" /> : <Square className="h-3.5 w-3.5" />}
                        </button>
                      )}
                      <span className="text-[9px] font-bold uppercase text-muted-foreground truncate flex-1 min-w-0">
                        {group.items[0]?.fiscal_document_id ? `NF ${group.invoice || 'sem número'}` : group.items[0]?.orders?.order_number ? `PED ${group.items[0].orders.order_number}` : 'Itens sem Doc'}
                      </span>
                    </div>
                    {group.totalValue > 0 && (
                      <span className="text-[9px] font-semibold text-primary bg-primary/5 px-1 py-0.5 rounded border border-primary/10 shrink-0">
                        R$ {group.totalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    {summarizeMovementInvoice(group.items).map(item => {
                      const selected = item.fiscal_document_id ? allSelected : selectedItems.has(item.id);
                      const fd = fiscalDetails(item.fiscal_documents);
                      return (
                        <button
                          key={item.id}
                          onClick={() => { if (isTarget) return; if (item.fiscal_document_id) onSelectMany?.(group.items.map(i=>i.id), !allSelected); else onToggleItem(item.id); }}
                          className={`w-full text-left rounded border p-2 text-xs transition-all ${
                            selected
                              ? 'bg-primary/10 border-primary/30 ring-1 ring-primary/20 shadow-sm'
                              : 'bg-card border-border/60 hover:bg-muted/50 hover:border-primary/20'
                          }`}
                        >
                        <div className="flex items-center gap-2">
                          <Package className={`h-3 w-3 shrink-0 ${selected ? 'text-primary' : 'text-muted-foreground'}`} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-primary truncate min-w-0 flex-1">
                                {fd?.recipient || item.item_description || 'Item sem descrição'}
                              </span>
                              {fd?.remitter && (
                                <div className="flex flex-col items-end shrink-0 max-w-[150px] bg-primary/5 rounded border border-primary/20 px-1.5 py-0.5">
                                  <span className="text-[10px] font-bold text-primary truncate w-full text-right" title={fd.remitter}>
                                    {fd.remitter}
                                  </span>
                                  {fd.remitter_cnpj && (
                                    <span className="text-[9px] font-bold text-primary tabular-nums">
                                      {fd.remitter_cnpj}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                          {selected && <CheckCircle className="h-3 w-3 text-primary shrink-0" />}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[10px] text-muted-foreground pl-5">
                          <span>{item.fiscal_document_id ? `${group.items.length} produto(s) · nota completa` : `Qtd: ${item.quantity}`}</span>
                          {item.pallet_count > 0 && <span>• {item.pallet_count} PLT</span>}
                          {item.weight_kg > 0 && <span>• {item.weight_kg.toLocaleString('pt-BR')} kg</span>}
                          {fd?.recipient_city && (
                            <span className="truncate border-l border-muted-foreground/30 pl-2 ml-1 max-w-[120px]">
                              {fd.recipient_city}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                    })}
                  </div>
                </div>
              );
            });
          })()
        )}
      </CardContent>
    </Card>
  );
}

export default function LoadReallocation() {
  const toast = useSonnerToast();
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogPage, setCatalogPage] = useState(1);
  const debouncedCatalogSearch = useDebouncedValue(catalogSearch, 300);
  const loadsQuery = useLoadsPage({
    page: catalogPage,
    pageSize: REALLOCATION_LOAD_PAGE_SIZE,
    filters: { search: debouncedCatalogSearch, statuses: REALLOCATION_ACTIVE_STATUSES },
  });
  const loads = useMemo(() => loadsQuery.data?.rows ?? [], [loadsQuery.data?.rows]);
  const loadTotal = loadsQuery.data?.totalCount ?? 0;
  const catalogPages = Math.max(1, Math.ceil(loadTotal / REALLOCATION_LOAD_PAGE_SIZE));
  const vehiclesQuery = useVehicles();
  const vehicles = vehiclesQuery.data ?? [];
  const { moveItems, isPending: moving } = useMoveLoadItems();
  const replanning = useLoadReplanning();
  const compositionBusy = moving || replanning.isPending;
  const confirmationPending = replanning.pending.length > 0 || !!replanning.recoveryError;
  const { currentTenant } = useTenant();
  const { user } = useAuth();

  const [sourceLoadId, setSourceLoadId] = useState<string>('');
  const [targetLoadId, setTargetLoadId] = useState<string>('');
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [moveError, setMoveError] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{
    id: string; at: Date; kind: 'move' | 'swap';
    fromLabel: string; toLabel: string;
    items?: Array<{ desc: string; pallets: number; weight: number }>;
    vehicleSwap?: { fromPlate: string; toPlate: string };
    success: boolean; errorCount?: number;
  }>>([]);
  const [lastResult, setLastResult] = useState<{ moved: number; errors: number; targetLabel: string } | null>(null);
  const [loadCache, setLoadCache] = useState<Map<string, Load>>(new Map());
  useEffect(() => { setCatalogPage(1); }, [debouncedCatalogSearch]);
  useEffect(() => {
    setSourceLoadId(''); setTargetLoadId(''); setSelectedItems(new Set());
    setHistory([]); setLastResult(null); setMoveError(null); setLoadCache(new Map()); setCatalogSearch(''); setCatalogPage(1);
  }, [currentTenant?.id, user?.id]);

  // Only show active loads (not delivered)
  const activeLoads = useMemo(() =>
    loads.filter(l => ['planned', 'assembling', 'ready', 'loading', 'loaded', 'divergent'].includes(l.status)),
    [loads]
  );

  const sourceItemsQuery = useLoadItems(sourceLoadId || undefined);
  const sourceItems = sourceItemsQuery.data ?? [];
  const loadingSource = sourceItemsQuery.isLoading;
  const targetItemsQuery = useLoadItems(targetLoadId || undefined);
  const targetItems = targetItemsQuery.data ?? [];
  const loadingTarget = targetItemsQuery.isLoading;

  // Fetch aggregate metadata (client/city) for all active loads to allow
  // hierarchical grouping in the selectors: Client → City → Route → Load.
  const activeLoadIds = useMemo(() => activeLoads.map(l => l.id), [activeLoads]);
  const loadMetaQuery = useQuery({
    queryKey: ['reallocation_load_meta', activeLoadIds.join(',')],
    enabled: activeLoadIds.length > 0,
    queryFn: async () => {
      const rows = [];
      for (let index = 0; index < activeLoadIds.length; index += REALLOCATION_FILTER_CHUNK) {
        const ids = activeLoadIds.slice(index, index + REALLOCATION_FILTER_CHUNK);
        rows.push(...await fetchAllPostgrestPages((from, to) => supabase
          .from('load_items')
          .select(`load_id, order_id, orders(order_number), ${selectLoadItemFiscalDocument('remitter, recipient, recipient_city, recipient_state, invoice_number')}`)
          .in('load_id', ids)
          .order('load_id', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)));
      }
      return rows;
    },
  });
  const allActiveItems = loadMetaQuery.data ?? [];
  const hasReadError = loadsQuery.isError || vehiclesQuery.isError || sourceItemsQuery.isError
    || targetItemsQuery.isError || loadMetaQuery.isError;
  const retryReads = () => void Promise.allSettled([
    loadsQuery.refetch(), vehiclesQuery.refetch(), loadMetaQuery.refetch(),
    ...(sourceLoadId ? [sourceItemsQuery.refetch()] : []),
    ...(targetLoadId ? [targetItemsQuery.refetch()] : []),
  ]);

  const norm = (v?: string | null) => normalizeCity(v);

  // Predominant client / city per load id
  const loadMeta = useMemo(() => {
    const byLoad = new Map<string, { remitters: Map<string, number>; clients: Map<string, number>; cities: Map<string, number> }>();
    for (const row of allActiveItems) {
      const fd = Array.isArray(row.fiscal_documents) ? row.fiscal_documents[0] : (row.fiscal_documents || {});
      const rem = fd?.remitter as string | null;
      const rec = fd?.recipient as string | null;
      const city = fd?.recipient_city as string | null;
      const state = fd?.recipient_state as string | null;
      const bucket = byLoad.get(row.load_id) || { remitters: new Map(), clients: new Map(), cities: new Map() };
      if (rem) bucket.remitters.set(rem, (bucket.remitters.get(rem) || 0) + 1);
      if (rec) bucket.clients.set(rec, (bucket.clients.get(rec) || 0) + 1);
      if (city) {
        const label = state ? `${city}/${state}` : city;
        bucket.cities.set(label, (bucket.cities.get(label) || 0) + 1);
      }
      byLoad.set(row.load_id, bucket);
    }
    const pick = (m: Map<string, number>) => {
      let best: string | null = null; let bestN = 0;
      m.forEach((n, k) => { if (n > bestN) { bestN = n; best = k; } });
      return best;
    };
    const out = new Map<string, { remitter: string | null; client: string | null; city: string | null }>();
    byLoad.forEach((b, id) => out.set(id, { remitter: pick(b.remitters), client: pick(b.clients), city: pick(b.cities) }));
    return out;
  }, [allActiveItems]);

  // Hierarchical tree: Client → City → Route (destination) → loads
  const groupedLoads = useMemo(() => {
    const tree = new Map<string, Map<string, Map<string, Load[]>>>();
    for (const l of activeLoads) {
      const meta = loadMeta.get(l.id);
      const client = meta?.client || 'Sem destinatário';
      const city = meta?.city || 'Sem cidade';
      const route = l.destination || 'Sem rota';
      const cKey = meta?.remitter ? `[FORN: ${meta.remitter}] ${client}` : client;
      const cityKey = city;
      const rKey = route;
      let byCity = tree.get(cKey);
      if (!byCity) { byCity = new Map(); tree.set(cKey, byCity); }
      let byRoute = byCity.get(cityKey);
      if (!byRoute) { byRoute = new Map(); byCity.set(cityKey, byRoute); }
      let arr = byRoute.get(rKey);
      if (!arr) { arr = []; byRoute.set(rKey, arr); }
      arr.push(l);
    }
    // Flatten to ordered SelectGroup structure: [{ header, loads }]
    const groups: Array<{ header: string; loads: Load[] }> = [];
    const clients = Array.from(tree.keys()).sort((a, b) => norm(a).localeCompare(norm(b)));
    for (const c of clients) {
      const byCity = tree.get(c)!;
      const cities = Array.from(byCity.keys()).sort((a, b) => norm(a).localeCompare(norm(b)));
      for (const city of cities) {
        const byRoute = byCity.get(city)!;
        const routes = Array.from(byRoute.keys()).sort((a, b) => norm(a).localeCompare(norm(b)));
        for (const r of routes) {
          const ls = byRoute.get(r)!.slice().sort((a, b) => norm(a.load_number).localeCompare(norm(b.load_number)));
          
          // Extrai o nome do fornecedor da chave cKey ([FORN: Nome] Cliente) para não poluir o cabeçalho excessivamente
          const remitterMatch = c.match(/\[FORN: (.*?)\]/);
          const remitterName = remitterMatch ? remitterMatch[1] : null;
          const clientName = c.replace(/\[FORN: .*?\]\s*/, '');
          
          // Abrevia nomes muito longos no cabeçalho para evitar quebra de layout
          const truncate = (s: string, max: number) => s.length > max ? s.slice(0, max) + '...' : s;
          const displayClient = truncate(clientName, 30);
          const displayRemitter = remitterName ? truncate(remitterName, 20) : null;

          const header = `${displayRemitter ? `${displayRemitter} → ` : ''}${displayClient} · ${city}${r && r !== city ? ` · ${r}` : ''}`;
          groups.push({ header, loads: ls });
        }
      }
    }
    return groups;
  }, [activeLoads, loadMeta]);

  const sourceLoad = activeLoads.find(l => l.id === sourceLoadId) || loadCache.get(sourceLoadId);
  const targetLoad = activeLoads.find(l => l.id === targetLoadId) || loadCache.get(targetLoadId);
  const rememberLoad = (id: string) => {
    const load = activeLoads.find((candidate) => candidate.id === id);
    if (load) setLoadCache((previous) => new Map(previous).set(id, load));
  };

  const toggleItem = (id: string) => {
    if (compositionBusy) return;
    setSelectedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleMoveItems = async () => {
    if (compositionBusy || confirmationPending || !sourceLoad || !targetLoad || selectedItems.size === 0) return;
    setLastResult(null); setMoveError(null);
    const movedItems: Array<{ desc: string; pallets: number; weight: number }> = [];

    const itemIds = Array.from(selectedItems);
    for (const id of itemIds) {
      const item = sourceItems.find(i => i.id === id);
      if (item) movedItems.push({ desc: item.item_description, pallets: item.pallet_count || 0, weight: item.weight_kg || 0 });
    }
    try {
      const items = itemIds.map(id => sourceItems.find(item => item.id === id));
      if (items.some(item => !item)) throw new Error('A composição mudou. Confira os itens atuais da origem.');
      const targetVehicle = vehicles.find(vehicle => vehicle.id === targetLoad.vehicle_id);
      assertReallocationCapacity({
        currentPallets: targetItems.reduce((sum, item) => sum + (item.pallet_count || 0), 0),
        currentWeightKg: targetItems.reduce((sum, item) => sum + (item.weight_kg || 0), 0),
        addedPallets: items.reduce((sum, item) => sum + (item?.pallet_count || 0), 0),
        addedWeightKg: items.reduce((sum, item) => sum + (item?.weight_kg || 0), 0),
        maxPallets: targetVehicle?.max_pallets || 0,
        maxWeightKg: targetVehicle?.max_weight_kg || 0,
      });
      const result = await moveItems({ sourceLoadId, targetLoadId, items: items.map(item => ({
        id: item!.id, fiscalDocumentId: item!.fiscal_document_id,
      })) });
      const fromLabel = sourceLoad.load_number; const toLabel = targetLoad.load_number;
      if (result.source_removed) setSourceLoadId('');
      setHistory(prev => [{ id: crypto.randomUUID(), at: new Date(), kind: 'move' as const,
        fromLabel, toLabel, items: movedItems, success: true }, ...prev].slice(0, 20));
      setLastResult({ moved: result.moved, errors: 0, targetLabel: toLabel });
      toast.success(
        result.source_removed
          ? `${result.moved} item(ns) realocado(s) para ${toLabel}. Carga ${fromLabel} ficou vazia e foi removida.`
          : `${result.moved} item(ns) realocado(s) para ${toLabel}`,
      );
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Não foi possível confirmar a realocação. Confira as duas cargas.');
      setMoveError(message); toast.error(message);
    } finally {
      // Require a fresh selection after either a rejection or an uncertain response.
      setSelectedItems(new Set());
    }
  };

  const selectedCount = uniqueMovementInvoices(sourceItems.filter(item=>selectedItems.has(item.id))).length;
  const selectedPallets = sourceItems.filter(i => selectedItems.has(i.id)).reduce((s, i) => s + (i.pallet_count || 0), 0);
  const selectedWeight = sourceItems.filter(i => selectedItems.has(i.id)).reduce((s, i) => s + (i.weight_kg || 0), 0);

  return (
    <div className="animate-fade-in space-y-4 w-full">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-primary" /> Mover Cargas entre Veículos
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Transfira NF-es e itens de uma carga para outra (e assim mude qual veículo as transporta).
          </p>
        </div>
        <Link to="/route-planning">
          <Button variant="outline" size="sm" className="gap-2">
            <RouteIcon className="h-3.5 w-3.5" />
            Voltar para Roteirização
          </Button>
        </Link>
      </div>

      {hasReadError && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 p-3 text-sm" role="alert">
          <AlertTriangle className="h-4 w-4 text-destructive" />
          <span>Não foi possível carregar todos os dados da realocação. Os seletores e as composições estão bloqueados para evitar uma movimentação com dados parciais.</span>
          <Button size="sm" variant="outline" onClick={retryReads}>Tentar novamente</Button>
        </div>
      )}

      {/* Load selectors */}
      <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/20 p-3">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="reallocation-load-search" className="text-xs font-medium text-muted-foreground mb-1 block">Buscar cargas ativas</label>
          <Input id="reallocation-load-search" value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Número, placa ou destino" />
        </div>
        <span className="text-xs text-muted-foreground">{loadTotal} carga(s) · página {catalogPage} de {catalogPages}</span>
        <Button type="button" size="sm" variant="outline" disabled={catalogPage <= 1 || loadsQuery.isFetching} onClick={() => setCatalogPage((page) => Math.max(1, page - 1))}>Anterior</Button>
        <Button type="button" size="sm" variant="outline" disabled={catalogPage >= catalogPages || loadsQuery.isFetching} onClick={() => setCatalogPage((page) => Math.min(catalogPages, page + 1))}>Próxima</Button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-end gap-2 md:gap-4 max-w-full">
        <div className="min-w-0">
          <label htmlFor="reallocation-source" className="text-xs font-medium text-muted-foreground mb-1 block">Carga Origem</label>
          <Select disabled={compositionBusy || hasReadError} value={sourceLoadId} onValueChange={v => { rememberLoad(v); setSourceLoadId(v); setSelectedItems(new Set()); }}>
            <SelectTrigger id="reallocation-source" className="w-full">
              <SelectValue placeholder="Selecione a carga de origem..." />
            </SelectTrigger>
            <SelectContent className="max-h-[420px] w-[var(--radix-select-trigger-width)] md:w-[450px]">
              {groupedLoads.map((g, idx) => (
                <SelectGroup key={`src-${idx}`}>
                  <SelectLabel className="text-[10px] uppercase tracking-wide text-muted-foreground bg-muted/30 py-1.5 px-2 mb-1 sticky top-0 z-10">
                    {g.header}
                  </SelectLabel>
                  {g.loads.map(l => (
                    <SelectItem key={l.id} value={l.id} disabled={l.id === targetLoadId} className="pl-6 py-2">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-primary">
                            {l.load_number}
                          </span>
                          {l.vehicles && (
                            <Badge variant="outline" className="text-[10px] h-4 px-1 py-0 border-primary/20 bg-primary/5">
                              {l.vehicles.plate}
                            </Badge>
                          )}
                        </div>
                        <span className="text-[10px] text-muted-foreground leading-tight truncate max-w-[380px]">
                          {g.header}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="hidden md:flex items-center justify-center mb-2">
          <ChevronRight className="h-5 w-5 text-muted-foreground" />
        </div>

        <div className="min-w-0">
          <label htmlFor="reallocation-target" className="text-xs font-medium text-muted-foreground mb-1 block">Carga Destino</label>
          <Select disabled={compositionBusy || hasReadError} value={targetLoadId} onValueChange={(value) => { rememberLoad(value); setTargetLoadId(value); }}>
            <SelectTrigger id="reallocation-target" className="w-full">
              <SelectValue placeholder="Selecione a carga de destino..." />
            </SelectTrigger>
            <SelectContent className="max-h-[420px] w-[var(--radix-select-trigger-width)] md:w-[450px]">
              {groupedLoads.map((g, idx) => (
                <SelectGroup key={`tgt-${idx}`}>
                  <SelectLabel className="text-[10px] uppercase tracking-wide text-muted-foreground bg-muted/30 py-1.5 px-2 mb-1 sticky top-0 z-10">
                    {g.header}
                  </SelectLabel>
                  {g.loads.map(l => (
                    <SelectItem key={l.id} value={l.id} disabled={l.id === sourceLoadId} className="pl-6 py-2">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-primary">
                            {l.load_number}
                          </span>
                          {l.vehicles && (
                            <Badge variant="outline" className="text-[10px] h-4 px-1 py-0 border-primary/20 bg-primary/5">
                              {l.vehicles.plate}
                            </Badge>
                          )}
                        </div>
                        <span className="text-[10px] text-muted-foreground leading-tight truncate max-w-[380px]">
                          {g.header}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Confirmation banner */}
      {moveError && <p role="alert" className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">{moveError}</p>}
      {lastResult && (
        <div className={`flex items-start gap-3 p-3 rounded-lg border ${
          lastResult.errors > 0 ? 'bg-warning/10 border-warning/30' : 'bg-success/10 border-success/30'
        }`}>
          <CheckCircle className={`h-5 w-5 shrink-0 mt-0.5 ${lastResult.errors > 0 ? 'text-warning' : 'text-success'}`} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold">
              {lastResult.errors > 0
                ? `${lastResult.moved} item(ns) movido(s), ${lastResult.errors} com erro`
                : `${lastResult.moved} item(ns) movido(s) com sucesso para ${lastResult.targetLabel}`}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              As capacidades das cargas e os totais foram atualizados. Veja o histórico abaixo para conferir.
            </p>
          </div>
          <button aria-label="Fechar confirmação" onClick={() => setLastResult(null)} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Action bar — sempre visível */}
      <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border flex-wrap">
        {!sourceLoadId || !targetLoadId ? (
          <>
            <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
            <span className="text-xs text-muted-foreground">
              Passo 1 — Selecione a <b>carga de origem</b> e a <b>carga de destino</b> nos campos acima.
            </span>
          </>
        ) : selectedCount === 0 ? (
          <>
            <Package className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-xs text-muted-foreground">
              Passo 2 — Clique nos itens (NF-es) da carga origem que quer mover para <b>{targetLoad?.load_number}</b>.
            </span>
            <div className="flex-1" />
            <Button size="sm" disabled>
              <ArrowRightLeft className="h-3.5 w-3.5 mr-2" /> Mover (selecione itens)
            </Button>
          </>
        ) : (
          <>
            <Badge className="bg-primary/10 text-primary">{selectedCount} nota(s) selecionada(s)</Badge>
            <span className="text-xs text-muted-foreground">
              {selectedPallets} pal · {selectedWeight.toLocaleString('pt-BR')} kg
            </span>
            <div className="flex-1" />
            <Button size="sm" onClick={handleMoveItems} disabled={compositionBusy || confirmationPending || hasReadError}>
              {moving ? 'Movendo...' : `Mover para ${targetLoad?.load_number}`}
              <ArrowRightLeft className="h-3.5 w-3.5 ml-2" />
            </Button>
          </>
        )}
      </div>

      <LoadReplanningPanel api={replanning} sourceId={sourceLoadId} targetId={targetLoadId}
        itemIds={Array.from(selectedItems)} disabled={moving} onConfirmed={result => {
          const label = loads.find(load => load.id === result.target_load_id)?.load_number || result.target_load_id;
          setMoveError(null); setSelectedItems(new Set());
          if (result.source_removed && sourceLoadId === result.source_load_id) setSourceLoadId('');
          setLastResult({ moved: result.moved, errors: 0, targetLabel: label });
          toast.success(`${result.moved} item(ns) replanejado(s) para ${label}. Paradas e histórico preservados.`);
        }} />

      {/* Side by side loads */}
      {hasReadError ? (
        <Card><CardContent className="py-12 text-center text-sm text-destructive">As composições não serão exibidas até todas as consultas serem concluídas com sucesso.</CardContent></Card>
      ) : sourceLoadId && targetLoadId ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 h-[calc(100vh-280px)] min-h-[600px]">
          {sourceLoad && (
            loadingSource ? (
              <Card className="h-full">
                <CardContent className="py-16 text-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent mx-auto mb-4" />
                  <p className="text-sm text-muted-foreground">Carregando itens da origem...</p>
                </CardContent>
              </Card>
            ) : (
              <LoadColumn
                load={sourceLoad}
                items={sourceItems}
                isLoading={loadingSource}
                vehicles={vehicles}
                selectedItems={selectedItems}
                onToggleItem={toggleItem}
                onSelectMany={(ids, checked) => {
                  if (compositionBusy) return;
                  setSelectedItems(prev => {
                    const next = new Set(prev);
                    if (checked) ids.forEach(id => next.add(id));
                    else ids.forEach(id => next.delete(id));
                    return next;
                  });
                }}
              />
            )
          )}
          {targetLoad && (
            loadingTarget ? (
              <Card className="h-full">
                <CardContent className="py-16 text-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent mx-auto mb-4" />
                  <p className="text-sm text-muted-foreground">Carregando itens do destino...</p>
                </CardContent>
              </Card>
            ) : (
              <LoadColumn
                load={targetLoad}
                items={targetItems}
                isLoading={loadingTarget}
                vehicles={vehicles}
                selectedItems={new Set()}
                onToggleItem={() => {}}
                isTarget
              />
            )
          )}
        </div>
      ) : (
        <Card>
          <CardContent className="py-16 text-center">
            <ArrowRightLeft className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">Selecione uma carga de origem e destino para começar a realocar itens</p>
          </CardContent>
        </Card>
      )}

      {/* History panel */}
      {history.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              Histórico desta sessão ({history.length})
            </CardTitle>
            <p className="text-[11px] text-muted-foreground">Movimentações feitas agora — confira se está tudo certo antes de sair</p>
          </CardHeader>
          <CardContent className="space-y-2 max-h-[300px] overflow-y-auto">
            {history.map(h => (
              <div key={h.id} className={`p-2.5 rounded-md border text-xs ${
                h.success ? 'bg-success/5 border-success/20' : 'bg-warning/5 border-warning/30'
              }`}>
                <div className="flex items-center gap-2 flex-wrap">
                  <CheckCircle className={`h-3.5 w-3.5 shrink-0 ${h.success ? 'text-success' : 'text-warning'}`} />
                  {h.kind === 'move' ? (
                    <>
                      <Badge variant="outline" className="text-[10px]">{h.fromLabel}</Badge>
                      <ArrowRightLeft className="h-3 w-3 text-muted-foreground" />
                      <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">{h.toLabel}</Badge>
                      <span className="text-muted-foreground">
                        {h.items?.length || 0} item(ns)
                        {h.errorCount && h.errorCount > 0 ? ` · ${h.errorCount} erro(s)` : ''}
                      </span>
                    </>
                  ) : (
                    <>
                      <Truck className="h-3.5 w-3.5 text-primary" />
                      <span className="font-medium">Troca de veículos:</span>
                      <Badge variant="outline" className="text-[10px]">{h.fromLabel} ↔ {h.toLabel}</Badge>
                      {h.vehicleSwap && (
                        <span className="text-muted-foreground">
                          {h.vehicleSwap.fromPlate} ↔ {h.vehicleSwap.toPlate}
                        </span>
                      )}
                    </>
                  )}
                  <span className="ml-auto text-[10px] text-muted-foreground">
                    {h.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                {h.kind === 'move' && h.items && h.items.length > 0 && (
                  <div className="mt-1.5 pl-5 space-y-0.5">
                    {h.items.slice(0, 5).map((it, i) => (
                      <div key={i} className="flex gap-3 text-[10px] text-muted-foreground">
                        <span className="truncate flex-1">{it.desc}</span>
                        {it.pallets > 0 && <span>{it.pallets} pal</span>}
                        {it.weight > 0 && <span>{it.weight.toLocaleString('pt-BR')} kg</span>}
                      </div>
                    ))}
                    {h.items.length > 5 && (
                      <div className="text-[10px] text-muted-foreground">+ {h.items.length - 5} mais</div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

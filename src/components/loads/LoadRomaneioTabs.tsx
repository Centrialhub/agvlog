import { useScopedAlerts } from '@/hooks/useAlertStore';
import { useEffect, useMemo, useState, useRef } from 'react';
import { isBillableFiscalDoc } from '@/lib/fiscal/documentStatus';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useHoldLoad, useUnholdLoad, useUpdateLoad, type Load } from '@/hooks/useLoads';
import type { LoadItem } from '@/hooks/useLoadItems';
import { useVehicles } from '@/hooks/useVehicles';
import { useDrivers } from '@/hooks/useDrivers';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useSonnerToast } from '@/hooks/useSonnerToast';
import LoadItemsPanel from './LoadItemsPanel';
import CTeWorkbench from './CTeWorkbench';
import NFSePanel from './NFSePanel';
import ManifestPanel from './ManifestPanel';
import LoadNotesPanel, { type LoadNotesPanelHandle } from './LoadNotesPanel';
import LoadAggregateRecoveryAlert from './LoadAggregateRecoveryAlert';
import { LoadRemovalAction } from './LoadRemovalAction';
import {
  FileText, DollarSign, Package, TrendingUp, FileSignature,
  HandCoins, ShieldCheck, Boxes, Files, Truck, Save, Plus,
  Unlock, Database, Network, DollarSign as DollarIcon, Bot, Search,
  Lock, ClipboardCheck, AlertTriangle, Pencil, FileSearch,
  FilePlus, Key,
  type LucideIcon,
} from 'lucide-react';
import type { Tables } from '@/integrations/supabase/types';
import { getErrorMessage } from '@/lib/errors';

export type LoadRomaneioDocument = Pick<Tables<'fiscal_documents'>,
  'id' | 'invoice_number' | 'reference_number' | 'document_type' | 'status' |
  'remitter' | 'remitter_cnpj' | 'recipient' | 'recipient_cnpj' | 'recipient_city' |
  'recipient_state' | 'recipient_neighborhood' | 'pallet_count' | 'weight_kg' |
  'value' | 'issue_date' | 'freight_value' | 'freight_value_original' |
  'freight_breakdown' | 'freight_overridden' | 'freight_override_reason' |
  'freight_confirmed_at' | 'delivery_meta' | 'client_load_source' | 'load_id' | 'deleted_at'
> & { is_historical?: boolean; current_delivery_attempt_id?: string | null; operational_metadata?: unknown };

interface Props {
  load: Load;
  documents: LoadRomaneioDocument[];
  items: LoadItem[];
  onSaved?: () => void;
}

type ActionButton =
  | { sep: true }
  | {
      sep?: false;
      icon: LucideIcon;
      label: string;
      color: string;
      primary?: boolean;
      onClick: () => void;
      disabled?: boolean;
    };

const OP_TYPES = [
  { value: '__none__', label: '— Selecionar —' },
  { value: 'transferencia', label: 'Transferência' },
  { value: 'distribuicao', label: 'Distribuição' },
  { value: 'coleta', label: 'Coleta' },
  { value: 'entrega', label: 'Entrega' },
  { value: 'redespacho', label: 'Redespacho' },
  { value: 'devolucao', label: 'Devolução' },
];

const ROMANEIO_TABS = new Set([
  'geral', 'despesas', 'dados', 'rent', 'manifesto',
  'adiant', 'risco', 'paletes', 'docs', 'ciot',
]);

const toLocalDT = (v?: string | null) => {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalDT = (v: string) => (v ? new Date(v).toISOString() : null);
const fmtMoney = (n?: number | null) =>
  n == null ? 'R$ 0,00' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function LoadRomaneioTabs({ load, documents, onSaved }: Props) {
  const notesPanel = useRef<LoadNotesPanelHandle>(null);
  const { promptAction } = useScopedAlerts();
  const toast = useSonnerToast();
  const currentDocuments = documents.filter(document => !document.is_historical);
  const { data: vehicles = [] } = useVehicles();
  const updateLoad = useUpdateLoad();
  const holdLoad = useHoldLoad();
  const unholdLoad = useUnholdLoad();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(() =>
    requestedTab && ROMANEIO_TABS.has(requestedTab) ? requestedTab : 'geral',
  );

  useEffect(() => {
    if (requestedTab && ROMANEIO_TABS.has(requestedTab)) setActiveTab(requestedTab);
  }, [requestedTab]);

  const { data: drivers = [] } = useDrivers();

  const [form, setForm] = useState({
    driver_id: load.driver_id || '__none__',
    vehicle_id: load.vehicle_id || '__none__',
    trailer_plate: load.trailer_plate || '',
    operation_type: load.operation_type || '__none__',
    origin: load.origin || '',
    destination: load.destination || '',
    actual_load_at: toLocalDT(load.actual_load_at),
    estimated_arrival_at: toLocalDT(load.estimated_arrival_at),
    gate_departure_at: toLocalDT(load.gate_departure_at),
    arrival_at: toLocalDT(load.arrival_at),
    ciot: load.ciot || '',
    monitored: !!load.monitored,
    dedicated_vehicle: !!load.dedicated_vehicle,
    monitor_responsible: load.monitor_responsible || '',
    sm_manager: load.sm_manager || '',
    sm_release: load.sm_release || '',
    driver_type: load.driver_type || '',
    merchandise_value: load.merchandise_value?.toString() || '',
    total_pallet_count: load.total_pallet_count?.toString() || '',
    total_weight_kg: load.total_weight_kg?.toString() || '',
    total_volume_m3: load.total_volume_m3?.toString() || '',
    notes: load.notes || '',
    distribution_manifest: load.distribution_manifest || '',
    shipment_manifest: load.shipment_manifest || '',
  });

  useEffect(() => {
    setForm({
      driver_id: load.driver_id || '__none__', vehicle_id: load.vehicle_id || '__none__',
      trailer_plate: load.trailer_plate || '', operation_type: load.operation_type || '__none__',
      origin: load.origin || '', destination: load.destination || '', actual_load_at: toLocalDT(load.actual_load_at),
      estimated_arrival_at: toLocalDT(load.estimated_arrival_at), gate_departure_at: toLocalDT(load.gate_departure_at),
      arrival_at: toLocalDT(load.arrival_at), ciot: load.ciot || '', monitored: !!load.monitored,
      dedicated_vehicle: !!load.dedicated_vehicle, monitor_responsible: load.monitor_responsible || '',
      sm_manager: load.sm_manager || '', sm_release: load.sm_release || '', driver_type: load.driver_type || '',
      merchandise_value: load.merchandise_value?.toString() || '', total_pallet_count: load.total_pallet_count?.toString() || '',
      total_weight_kg: load.total_weight_kg?.toString() || '', total_volume_m3: load.total_volume_m3?.toString() || '',
      notes: load.notes || '', distribution_manifest: load.distribution_manifest || '', shipment_manifest: load.shipment_manifest || '',
    });
  }, [load]);

  const vehicle = useMemo(() => vehicles.find(candidate => candidate.id === load.vehicle_id), [vehicles, load.vehicle_id]);

  // Totais NF e CT-e
  const nfeTotal = useMemo(() => documents
    .filter(document => document.document_type === 'inbound' && isBillableFiscalDoc(document))
    .reduce((sum, document) => sum + Number(document.value || 0), 0), [documents]);
  const nfeQty = useMemo(() => documents.filter(document => document.document_type === 'inbound' && isBillableFiscalDoc(document)).length, [documents]);
  const deliveriesQty = useMemo(() => {
    const recipients = new Set(
      documents
        .filter(document => document.document_type === 'inbound')
        .map(document => (document.recipient || '').trim().toUpperCase())
        .filter(Boolean)
    );
    return recipients.size;
  }, [documents]);

  const { data: ctes = [] } = useQuery({
    queryKey: ['romaneio_ctes', load.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cte_documents')
        .select('id, cte_number, cte_series, freight_value, cargo_value, status, is_voided, recipient')
        .contains('load_ids', [load.id]);
      if (error) throw error;
      return data || [];
    },
  });
  const cteTotal = useMemo(() => ctes
    .filter(document => !document.is_voided && isBillableFiscalDoc(document))
    .reduce((sum, document) => sum + Number(document.freight_value || 0), 0), [ctes]);

  // Despesas (via dispatch_trips)
  const { data: tripIds = [] } = useQuery({
    queryKey: ['romaneio_trip_ids', load.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('dispatch_trips')
        .select('id')
        .eq('load_id', load.id);
      if (error) throw error;
      return (data || []).map(trip => trip.id);
    },
  });

  const { data: expenses = [] } = useQuery({
    queryKey: ['romaneio_expenses', tripIds],
    enabled: tripIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('driver_expenses')
        .select('id, category, amount, expense_at, notes, approval_status, dispatch_trip_id')
        .in('dispatch_trip_id', tripIds);
      if (error) throw error;
      return data || [];
    },
  });
  const totalExpenses = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const advances = expenses.filter(expense => /adiant/i.test(expense.category || ''));
  const totalAdvances = advances.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const otherExpenses = expenses.filter(expense => !/adiant/i.test(expense.category || ''));

  // Stops
  const { data: stops = [] } = useQuery({
    queryKey: ['romaneio_stops', tripIds],
    enabled: tripIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('dispatch_stops')
        .select('id, stop_order, destination, status, planned_arrival_at, actual_arrival_at, clients(company_name)')
        .in('dispatch_trip_id', tripIds)
        .order('stop_order');
      if (error) throw error;
      return data || [];
    },
  });

  // Capacidade
  const palletPct = vehicle?.max_pallets ? Math.round(((load.total_pallet_count || 0) / vehicle.max_pallets) * 100) : null;
  const weightPct = vehicle?.max_weight_kg ? Math.round(((load.total_weight_kg || 0) / vehicle.max_weight_kg) * 100) : null;
  const volumePct = vehicle?.max_volume_m3 ? Math.round(((load.total_volume_m3 || 0) / vehicle.max_volume_m3) * 100) : null;

  const rentability = useMemo(() => {
    const revenue = cteTotal;
    const cost = totalExpenses;
    const profit = revenue - cost;
    const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
    return { revenue, cost, profit, margin };
  }, [cteTotal, totalExpenses]);

  const handleSave = async () => {
    if (notesPanel.current?.reviewPending()) return;
    try {
      const changes:Partial<Load>={
        driver_id: form.driver_id !== '__none__' ? form.driver_id : null,
        vehicle_id: form.vehicle_id !== '__none__' ? form.vehicle_id : null,
        trailer_plate: form.trailer_plate || null,
        operation_type: form.operation_type !== '__none__'
          ? form.operation_type as NonNullable<Load["operation_type"]>
          : null,
        origin: form.origin || null,
        destination: form.destination || null,
        estimated_arrival_at: fromLocalDT(form.estimated_arrival_at),
        actual_load_at: fromLocalDT(form.actual_load_at),
        gate_departure_at: fromLocalDT(form.gate_departure_at),
        arrival_at: fromLocalDT(form.arrival_at),
        driver_type: form.driver_type || null,
        monitor_responsible: form.monitor_responsible || null,
        sm_manager: form.sm_manager || null,
        sm_release: form.sm_release || null,
        monitored: form.monitored,
        ciot: form.ciot || null,
        merchandise_value: form.merchandise_value ? Number(form.merchandise_value) : null,
        notes: form.notes || null,
        distribution_manifest: form.distribution_manifest || null,
        shipment_manifest: form.shipment_manifest || null,
      };
      for(const key of Object.keys(changes) as Array<keyof Load>){
        const previous=load[key]??null,next=changes[key]??null;
        const same=key.endsWith('_at')&&previous&&next
          ?toLocalDT(String(previous))===toLocalDT(String(next)):previous===next;
        if(same||(key==='monitored'&&Boolean(previous)===next))delete changes[key];
      }
      if (!Object.keys(changes).length) {
        toast.info('Cabeçalho sem alterações. Confirme a baixa ou a ocorrência na própria nota.');
        return;
      }
      await updateLoad.mutateAsync({id:load.id,expectedVersion:load.version,
        reason:'Cabeçalho do romaneio atualizado pelo operador.',...changes});
      toast.success('Cabeçalho do romaneio salvo');
      onSaved?.();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error));
    }
  };

  const handleHold = async () => {
    const reason = await promptAction('Descreva o motivo do bloqueio operacional.', {
      title: 'Bloquear carga',
      label: 'Motivo do bloqueio',
    });
    if (!reason) return;
    if (reason.trim().length < 5) {
      toast.error('Informe um motivo com pelo menos 5 caracteres.');
      return;
    }
    try {
      await holdLoad.mutateAsync({ id: load.id, expectedVersion: load.version, reason: reason.trim() });
      toast.success('Carga bloqueada operacionalmente');
      onSaved?.();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Não foi possível bloquear a carga'));
    }
  };

  const handleUnhold = async () => {
    try {
      await unholdLoad.mutateAsync({ id: load.id, expectedVersion: load.version });
      toast.success('Carga liberada para operação');
      onSaved?.();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Não foi possível liberar a carga'));
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="p-2"><LoadAggregateRecoveryAlert loadId={load.id} /></div>
      {/* Barra de ações rápidas (replica do sistema legado, com cores) */}
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-2 border-b bg-gradient-to-r from-primary/10 via-primary/5 to-transparent">
        {([
          // OPERAÇÃO
          { icon: Unlock, label: 'Liberar Travas', color: 'text-amber-600',
            onClick: handleUnhold, disabled: !load.on_hold },
          { icon: Lock, label: 'Bloquear', color: 'text-slate-600',
            onClick: handleHold, disabled: !!load.on_hold },
          { icon: Pencil, label: 'Editar', color: 'text-sky-600',
            onClick: () => { const el = document.getElementById('romaneio-form-top'); el?.scrollIntoView({ behavior: 'smooth' }); toast.info('Edite os campos abaixo e clique em Salvar.'); } },
          { icon: Save, label: 'Salvar cabeçalho', color: 'text-white', primary: true, onClick: handleSave },
          { sep: true },
          // INTEGRAÇÕES
          { icon: Database, label: 'WMS', color: 'text-emerald-600',
            onClick: () => navigate('/inventory') },
          { icon: Network, label: 'EDI', color: 'text-indigo-600',
            onClick: () => navigate('/integration-health') },
          { icon: Bot, label: 'RPA', color: 'text-purple-600',
            onClick: () => navigate('/ingestion') },
          { sep: true },
          // FINANCEIRO
          { icon: DollarIcon, label: 'Financeiro', color: 'text-green-600',
            onClick: () => navigate('/financial') },
          { icon: HandCoins, label: 'Receber', color: 'text-green-700',
            onClick: () => navigate('/receivables') },
          { sep: true },
          // DOCUMENTOS FISCAIS
          { icon: FileSearch, label: 'CON (Monitor)', color: 'text-blue-600',
            onClick: () => navigate(`/cte-hub?tab=monitor&load=${load.load_number}`) },
          { icon: Search, label: 'Consultar CT-e', color: 'text-blue-700',
            onClick: () => navigate(`/cte-hub?tab=consulta&load=${load.load_number}`) },
          { icon: Files, label: 'ORT', color: 'text-orange-600',
            onClick: () => navigate('/ort-management') },
          { icon: FileSignature, label: 'MDF-e', color: 'text-indigo-600',
            onClick: () => setActiveTab('manifesto') },
          { icon: FilePlus, label: 'Novo Doc.', color: 'text-teal-600',
            onClick: () => navigate(`/fiscal-documents?load=${load.id}`) },
          { icon: Key, label: 'Chave Acesso', color: 'text-yellow-600',
            onClick: () => navigate(`/cte-hub?tab=consulta&key=${load.id}`) },
          { sep: true },
          // OPERACIONAL / QUALIDADE
          { icon: ClipboardCheck, label: 'Checklist', color: 'text-cyan-600',
            onClick: () => navigate(`/checklists?load=${load.id}`) },
          { icon: AlertTriangle, label: 'Ocorrência', color: 'text-red-600',
            onClick: () => navigate(`/incidents?load=${load.id}`) },
          { icon: FileText, label: 'Imprimir', color: 'text-zinc-600',
            onClick: () => window.print() },
        ] satisfies ActionButton[]).map((b, i) => {
          if (b.sep) return <div key={`sep-${i}`} className="h-6 w-px bg-border mx-1" />;
          const Icon = b.icon;
          return (
            <Button
              key={b.label}
              size="sm"
              variant={b.primary ? 'default' : 'outline'}
              className={`h-8 px-2 text-xs gap-1 ${b.primary ? 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm' : 'bg-background hover:bg-muted'}`}
              onClick={b.onClick}
              disabled={b.disabled}
              title={b.label}
            >
              <Icon className={`h-3.5 w-3.5 ${b.primary ? '' : b.color}`} />
              <span className="hidden lg:inline">{b.label}</span>
            </Button>
          );
        })}
      </div>
      <div className="px-2 py-2"><LoadRemovalAction load={load} documentIds={currentDocuments.filter(doc => doc.document_type === 'inbound' && !doc.deleted_at).map(doc => doc.id)} /></div>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="w-full justify-start rounded-none border-b bg-muted/40 h-auto flex-wrap p-0">
          <TabsTrigger value="geral" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none border-r"><FileText className="h-3 w-3 mr-1" />Geral</TabsTrigger>
          <TabsTrigger value="despesas" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none border-r"><DollarSign className="h-3 w-3 mr-1" />Despesas/Custo Extra</TabsTrigger>
          <TabsTrigger value="dados" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none border-r"><Package className="h-3 w-3 mr-1" />Dados da Carga</TabsTrigger>
          <TabsTrigger value="rent" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none border-r"><TrendingUp className="h-3 w-3 mr-1" />Rentabilidade</TabsTrigger>
          <TabsTrigger value="manifesto" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none border-r"><FileSignature className="h-3 w-3 mr-1" />MDF-e</TabsTrigger>
          <TabsTrigger value="adiant" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none border-r"><HandCoins className="h-3 w-3 mr-1" />Adiantamentos</TabsTrigger>
          <TabsTrigger value="risco" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none border-r"><ShieldCheck className="h-3 w-3 mr-1" />Gerenciadora de Risco</TabsTrigger>
          <TabsTrigger value="paletes" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none border-r"><Boxes className="h-3 w-3 mr-1" />Mov. Paletes</TabsTrigger>
          <TabsTrigger value="docs" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none border-r"><Files className="h-3 w-3 mr-1" />Documentos</TabsTrigger>
          <TabsTrigger value="ciot" className="data-[state=active]:bg-background data-[state=active]:shadow-none rounded-none"><Truck className="h-3 w-3 mr-1" />CIOT Frota</TabsTrigger>
        </TabsList>

        {/* ===================== GERAL ===================== */}
        <TabsContent value="geral" className="p-4 space-y-4 m-0">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* COLUNA 1 */}
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase text-muted-foreground border-b pb-1">Identificação & Datas</div>
              <div>
                <Label className="text-[10px]">Motorista</Label>
                <SearchableSelect
                  value={form.driver_id}
                  onChange={v => {
                    const drv = drivers.find(driver => driver.id === v);
                    setForm(f => ({
                      ...f,
                      driver_id: v,
                      // Auto-fill plate from driver's current vehicle (only if empty/none)
                      vehicle_id:
                        drv?.current_vehicle_id && (f.vehicle_id === '__none__' || !f.vehicle_id)
                          ? drv.current_vehicle_id
                          : f.vehicle_id,
                    }));
                  }}
                  options={[
                    { value: '__none__', label: '— Nenhum —' },
                    ...drivers.map(driver => ({ value: driver.id, label: driver.name })),
                  ]}
                  placeholder="Selecionar motorista"
                  searchPlaceholder="Digite o nome..."
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px]">Placa</Label>
                  <SearchableSelect
                    value={form.vehicle_id}
                    onChange={v => setForm({ ...form, vehicle_id: v })}
                    options={[
                      { value: '__none__', label: '— Nenhum —' },
                      ...vehicles.map(vehicleOption => ({
                        value: vehicleOption.id,
                        label: vehicleOption.plate,
                        hint: vehicleOption.nickname || undefined,
                      })),
                    ]}
                    placeholder="Placa"
                    searchPlaceholder="Digite a placa..."
                  />
                </div>
                <div>
                  <Label className="text-[10px]">Placa Carreta</Label>
                  <Input className="h-8 text-xs" value={form.trailer_plate} onChange={e => setForm({ ...form, trailer_plate: e.target.value.toUpperCase() })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px]">% Ocup. M³</Label>
                  <div className={`h-8 text-xs rounded-md border px-2 flex items-center font-semibold ${volumePct && volumePct > 100 ? 'bg-destructive/10 text-destructive border-destructive/30' : 'bg-muted/40'}`}>
                    {volumePct ?? 0}%
                  </div>
                </div>
                <div>
                  <Label className="text-[10px]">% Ocup. KG</Label>
                  <div className={`h-8 text-xs rounded-md border px-2 flex items-center font-semibold ${weightPct && weightPct > 100 ? 'bg-destructive/10 text-destructive border-destructive/30' : 'bg-muted/40'}`}>
                    {weightPct ?? 0}%
                  </div>
                </div>
              </div>
              <div>
                <Label className="text-[10px]">Data Emissão</Label>
                <Input className="h-8 text-xs" disabled value={new Date(load.created_at).toLocaleString('pt-BR')} />
              </div>
              <div>
                <Label className="text-[10px]">Data do Carregamento</Label>
                <Input aria-label="Data do Carregamento" type="datetime-local" className="h-8 text-xs" value={form.actual_load_at} onChange={e=>setForm({...form,actual_load_at:e.target.value})} />
              </div>
              <div>
                <Label className="text-[10px]">Data Previsão Chegada</Label>
                <Input type="datetime-local" className="h-8 text-xs" value={form.estimated_arrival_at} onChange={e => setForm({ ...form, estimated_arrival_at: e.target.value })} />
              </div>
              <div>
                <Label className="text-[10px]">Data Saída (Portaria)</Label>
                <Input aria-label="Data Saída (Portaria)" type="datetime-local" className="h-8 text-xs" value={form.gate_departure_at} onChange={e=>setForm({...form,gate_departure_at:e.target.value})} />
              </div>
              <div>
                <Label className="text-[10px]">Data de Chegada</Label>
                <Input aria-label="Data de Chegada" type="datetime-local" className="h-8 text-xs" value={form.arrival_at} onChange={e=>setForm({...form,arrival_at:e.target.value})} />
              </div>
            </div>

            {/* COLUNA 2 */}
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase text-muted-foreground border-b pb-1">Operação & Carga</div>
              <div>
                <Label className="text-[10px]">Tipo Operação (Romexp)</Label>
                <SearchableSelect
                  value={form.operation_type}
                  onChange={v => setForm({ ...form, operation_type: v })}
                  options={OP_TYPES.map(o => ({ value: o.value, label: o.label }))}
                  placeholder="— Selecionar —"
                  searchPlaceholder="Digite o tipo..."
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px]">Origem</Label>
                  <Input className="h-8 text-xs" value={form.origin} onChange={e => setForm({ ...form, origin: e.target.value })} />
                </div>
                <div>
                  <Label className="text-[10px]">Destino</Label>
                  <Input className="h-8 text-xs" value={form.destination} onChange={e => setForm({ ...form, destination: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px]">Peso Total (kg)</Label>
                  <Input aria-label="Peso Total (kg)" type="number" step="0.01" className="h-8 text-xs" value={load.total_weight_kg ?? 0} disabled title="Total calculado a partir dos itens atuais" />
                </div>
                <div>
                  <Label className="text-[10px]">Volume M³</Label>
                  <Input aria-label="Volume M³" type="number" step="0.001" className="h-8 text-xs" value={load.total_volume_m3 ?? 0} disabled title="Total calculado a partir dos itens atuais" />
                </div>
              </div>
              <div>
                <Label className="text-[10px]">Paletes</Label>
                <Input aria-label="Paletes" type="number" className="h-8 text-xs" value={load.total_pallet_count ?? 0} disabled title="Total calculado a partir dos itens atuais" />
              </div>
              <div>
                <Label className="text-[10px]">Valor CT-e Bruto (auto)</Label>
                <Input className="h-8 text-xs font-semibold" disabled value={fmtMoney(cteTotal)} />
              </div>
              <div>
                <Label className="text-[10px]">Observações</Label>
                <Textarea rows={3} className="text-xs" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
              </div>
            </div>

            {/* COLUNA 3 */}
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase text-muted-foreground border-b pb-1">Notas & Monitoramento</div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label className="text-[10px]">Qtd Entregas</Label>
                  <Input className="h-8 text-xs" disabled value={deliveriesQty} />
                </div>
                <div>
                  <Label className="text-[10px]">Qtd NFS</Label>
                  <Input className="h-8 text-xs" disabled value={nfeQty} />
                </div>
                <div>
                  <Label className="text-[10px]">Valor Total NFS</Label>
                  <Input className="h-8 text-xs font-semibold" disabled value={fmtMoney(nfeTotal)} />
                </div>
              </div>
              <div>
                <Label className="text-[10px]">CIOT</Label>
                <Input className="h-8 text-xs" value={form.ciot} onChange={e => setForm({ ...form, ciot: e.target.value })} />
              </div>
              <div>
                <Label className="text-[10px]">Tipo Motorista</Label>
                <Input aria-label="Tipo Motorista" maxLength={160} className="h-8 text-xs" value={form.driver_type} onChange={e=>setForm({...form,driver_type:e.target.value})} />
              </div>
              <div>
                <Label className="text-[10px]">Resp. Monitoramento</Label>
                <Input aria-label="Resp. Monitoramento" maxLength={160} className="h-8 text-xs" value={form.monitor_responsible} onChange={e=>setForm({...form,monitor_responsible:e.target.value})} />
              </div>
              <div className="flex items-center justify-between p-2 border rounded-md">
                <Label className="text-xs">Monitorado</Label>
                <Switch aria-label="Monitorado" checked={form.monitored} onCheckedChange={value=>setForm({...form,monitored:value})} />
              </div>
            </div>
          </div>

          {/* Painel de Notas Fiscais (POPUP_LG_ROMEXP_CLI) */}
          <LoadNotesPanel ref={notesPanel} load={load} documents={documents} onSaved={onSaved} onLoadRemoved={() => navigate('/loads')} />

          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={updateLoad.isPending}>
              <Save className="h-3.5 w-3.5 mr-1" />
              {updateLoad.isPending ? 'Salvando...' : 'Salvar Cabeçalho'}
            </Button>
          </div>
          <details className="border rounded-md">
            <summary className="cursor-pointer px-3 py-2 bg-muted/40 text-xs font-semibold">Paradas / Roteiro — consulta opcional</summary>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-[10px]">#</TableHead>
                  <TableHead className="text-[10px]">Destino</TableHead>
                  <TableHead className="text-[10px]">Cliente</TableHead>
                  <TableHead className="text-[10px]">Status</TableHead>
                  <TableHead className="text-[10px]">Previsto</TableHead>
                  <TableHead className="text-[10px]">Chegada</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stops.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-4">Nenhuma parada — despache a carga para gerar o roteiro.</TableCell></TableRow>
                ) : stops.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="text-xs font-semibold">{s.stop_order}</TableCell>
                    <TableCell className="text-xs">{s.destination}</TableCell>
                    <TableCell className="text-xs">{s.clients?.company_name || '—'}</TableCell>
                    <TableCell className="text-xs"><Badge variant="outline" className="text-[10px]">{s.status}</Badge></TableCell>
                    <TableCell className="text-xs">{s.planned_arrival_at ? new Date(s.planned_arrival_at).toLocaleString('pt-BR') : '—'}</TableCell>
                    <TableCell className="text-xs">{s.actual_arrival_at ? new Date(s.actual_arrival_at).toLocaleString('pt-BR') : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </details>
        </TabsContent>

        {/* ===================== DESPESAS ===================== */}
        <TabsContent value="despesas" className="p-4 space-y-3 m-0">
          <div className="flex items-center justify-between">
            <div className="text-xs text-muted-foreground">
              Total geral: <span className="font-bold text-foreground">{fmtMoney(totalExpenses)}</span> · {expenses.length} lançamento(s)
            </div>
            <Button size="sm" variant="outline" onClick={() => window.open(`/expense-approval`, '_self')}>
              <Plus className="h-3 w-3 mr-1" /> Gerenciar Despesas
            </Button>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Data</TableHead>
                <TableHead className="text-xs">Categoria</TableHead>
                <TableHead className="text-xs">Status</TableHead>
                <TableHead className="text-xs">Obs.</TableHead>
                <TableHead className="text-xs text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {otherExpenses.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center text-xs text-muted-foreground py-6">Sem despesas registradas para esta carga.</TableCell></TableRow>
              ) : otherExpenses.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="text-xs">{new Date(e.expense_at).toLocaleDateString('pt-BR')}</TableCell>
                  <TableCell className="text-xs">{e.category}</TableCell>
                  <TableCell className="text-xs"><Badge variant="outline" className="text-[10px]">{e.approval_status}</Badge></TableCell>
                  <TableCell className="text-xs">{e.notes || '—'}</TableCell>
                  <TableCell className="text-xs text-right font-medium">{fmtMoney(Number(e.amount))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>

        {/* ===================== DADOS DA CARGA ===================== */}
        <TabsContent value="dados" className="p-4 m-0">
          <LoadItemsPanel
            loadId={load.id}
            vehicleMaxPallets={vehicle?.max_pallets}
            vehicleMaxWeight={vehicle?.max_weight_kg}
          />
        </TabsContent>

        {/* ===================== RENTABILIDADE ===================== */}
        <TabsContent value="rent" className="p-4 m-0">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card><CardContent className="py-3"><div className="text-[10px] uppercase text-muted-foreground">Receita (CT-es)</div><div className="text-lg font-bold text-success">{fmtMoney(rentability.revenue)}</div></CardContent></Card>
            <Card><CardContent className="py-3"><div className="text-[10px] uppercase text-muted-foreground">Custos (Despesas)</div><div className="text-lg font-bold text-destructive">{fmtMoney(rentability.cost)}</div></CardContent></Card>
            <Card><CardContent className="py-3"><div className="text-[10px] uppercase text-muted-foreground">Lucro</div><div className={`text-lg font-bold ${rentability.profit >= 0 ? 'text-success' : 'text-destructive'}`}>{fmtMoney(rentability.profit)}</div></CardContent></Card>
            <Card><CardContent className="py-3"><div className="text-[10px] uppercase text-muted-foreground">Margem</div><div className={`text-lg font-bold ${rentability.margin >= 0 ? 'text-success' : 'text-destructive'}`}>{rentability.margin.toFixed(1)}%</div></CardContent></Card>
          </div>
          <p className="text-[11px] text-muted-foreground mt-3">Cálculo: Receita (soma frete CT-es ativos) − Despesas (driver_expenses dos trips da carga).</p>
        </TabsContent>

        {/* ===================== MANIFESTO ===================== */}
        <TabsContent value="manifesto" className="p-4 m-0">
          <ManifestPanel load={load} />
        </TabsContent>

        {/* ===================== ADIANTAMENTOS ===================== */}
        <TabsContent value="adiant" className="p-4 space-y-3 m-0">
          <div className="text-xs text-muted-foreground">
            Total adiantado: <span className="font-bold text-foreground">{fmtMoney(totalAdvances)}</span> · {advances.length} lançamento(s)
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Data</TableHead>
                <TableHead className="text-xs">Categoria</TableHead>
                <TableHead className="text-xs">Status</TableHead>
                <TableHead className="text-xs text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {advances.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="text-center text-xs text-muted-foreground py-6">Sem adiantamentos registrados.</TableCell></TableRow>
              ) : advances.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="text-xs">{new Date(e.expense_at).toLocaleDateString('pt-BR')}</TableCell>
                  <TableCell className="text-xs">{e.category}</TableCell>
                  <TableCell className="text-xs"><Badge variant="outline" className="text-[10px]">{e.approval_status}</Badge></TableCell>
                  <TableCell className="text-xs text-right font-medium">{fmtMoney(Number(e.amount))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>

        {/* ===================== RISCO ===================== */}
        <TabsContent value="risco" className="p-4 m-0 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div><Label className="text-[10px]">Gerenciadora SM</Label><Input aria-label="Gerenciadora SM" maxLength={160} className="h-8 text-xs" value={form.sm_manager} onChange={e=>setForm({...form,sm_manager:e.target.value})} /></div>
            <div><Label className="text-[10px]">Liberação SM</Label><Input aria-label="Liberação SM" maxLength={160} className="h-8 text-xs" value={form.sm_release} onChange={e=>setForm({...form,sm_release:e.target.value})} /></div>
            <div><Label className="text-[10px]">Resp. Monitoramento</Label><Input aria-label="Resp. Monitoramento" maxLength={160} className="h-8 text-xs" value={form.monitor_responsible} onChange={e=>setForm({...form,monitor_responsible:e.target.value})} /></div>
            <div className="flex items-center justify-between p-2 border rounded-md"><Label className="text-xs">Monitorado</Label><Switch aria-label="Monitorado" checked={form.monitored} onCheckedChange={value=>setForm({...form,monitored:value})} /></div>
          </div>
          <div className="flex justify-end"><Button onClick={handleSave} size="sm"><Save className="h-3 w-3 mr-1" />Salvar</Button></div>
        </TabsContent>

        {/* ===================== PALETES ===================== */}
        <TabsContent value="paletes" className="p-4 m-0 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <Card><CardContent className="py-3"><div className="text-[10px] uppercase text-muted-foreground">Paletes Carregados</div><div className="text-lg font-bold">{load.total_pallet_count || 0}</div></CardContent></Card>
            <Card><CardContent className="py-3"><div className="text-[10px] uppercase text-muted-foreground">Capacidade Veículo</div><div className="text-lg font-bold">{vehicle?.max_pallets ?? '—'}</div></CardContent></Card>
            <Card><CardContent className="py-3"><div className="text-[10px] uppercase text-muted-foreground">Ocupação</div><div className={`text-lg font-bold ${(palletPct ?? 0) > 100 ? 'text-destructive' : ''}`}>{palletPct ?? 0}%</div></CardContent></Card>
          </div>
          <p className="text-[11px] text-muted-foreground">A movimentação detalhada de paletes (saída/retorno) está disponível na execução da viagem (Driver Workspace).</p>
        </TabsContent>

        {/* ===================== DOCUMENTOS ===================== */}
        <TabsContent value="docs" className="p-4 m-0 space-y-4">
          <CTeWorkbench loadId={load.id} loadNumber={load.load_number} destination={load.destination} documents={currentDocuments} />
          <NFSePanel
            loadId={load.id}
            loadNumber={load.load_number}
            destination={load.destination}
            defaultClientName={currentDocuments[0]?.recipient ?? null}
            defaultClientCnpj={currentDocuments[0]?.recipient_cnpj ?? null}
            freightTotal={currentDocuments.reduce((sum, document) => sum + Number(document.freight_value || 0), 0)}
          />
        </TabsContent>

        {/* ===================== CIOT FROTA ===================== */}
        <TabsContent value="ciot" className="p-4 m-0 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div><Label className="text-[10px]">CIOT</Label><Input className="h-8 text-xs font-mono" value={form.ciot} onChange={e => setForm({ ...form, ciot: e.target.value })} placeholder="000000000000" /></div>
            <div><Label className="text-[10px]">Tipo Motorista</Label><Input aria-label="Tipo Motorista" maxLength={160} className="h-8 text-xs" value={form.driver_type} onChange={e=>setForm({...form,driver_type:e.target.value})} /></div>
            <div><Label className="text-[10px]">Placa Cavalo</Label><Input className="h-8 text-xs" disabled value={vehicle?.plate || '—'} /></div>
            <div><Label className="text-[10px]">Placa Carreta</Label><Input className="h-8 text-xs" value={form.trailer_plate} onChange={e => setForm({ ...form, trailer_plate: e.target.value.toUpperCase() })} /></div>
          </div>
          <p className="text-[11px] text-muted-foreground">O CIOT é obrigatório para motoristas autônomos em operações de fretamento. Salvo junto ao cabeçalho.</p>
          <div className="flex justify-end"><Button onClick={handleSave} size="sm"><Save className="h-3 w-3 mr-1" />Salvar</Button></div>
        </TabsContent>
      </Tabs>
    </Card>
  );
}

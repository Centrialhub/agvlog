import {formatLoadNumber} from '@/lib/loads/loadNumberLabel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {useLoadLiveUpdates} from '@/hooks/useLoadLiveUpdates';
import { supabase } from '@/integrations/supabase/client';
import { useTenant } from '@/hooks/useTenant';
import { useAuth } from '@/hooks/useAuth';
import { isRecord } from '@/lib/loads/operationDocumentOutcome';
import { useTransitionLoadStatus, LOAD_STATUS_LABELS, Load, type LoadStatus } from '@/hooks/useLoads';
import { useLoadItems } from '@/hooks/useLoadItems';
import { useVehicles } from '@/hooks/useVehicles';
import { useDispatchRoutePlan } from '@/hooks/route-planning/useDispatchRoutePlan';
import DispatchRecoveryPanel from '@/components/route-planning/DispatchRecoveryPanel';
import { useGenerateCTe } from '@/hooks/useGenerateCTe';
import { calculateFreight, type FreightResult } from '@/hooks/useFreightCalculator';
import FreightBreakdownPanel from '@/components/freight/FreightBreakdownPanel';
import { getNextStatuses } from '@/lib/statusPipeline';
import { useToast } from '@/hooks/use-toast';
import LoadRomaneioTabs, { type LoadRomaneioDocument } from '@/components/loads/LoadRomaneioTabs';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  ArrowLeft, ArrowRight, FileText, Truck, User,
  MapPin, Calendar, AlertTriangle, Route as RouteIcon,
} from 'lucide-react';
import { getErrorMessage } from '@/lib/errors';
import {
  isDriverTripStarted,
  resolveCanonicalTripLink,
  type CanonicalLoadTripLink,
} from '@/lib/driverTrip';
import { TRIP_ACTIVE_STATUSES } from '@/lib/status';
import TripOperationalEventsPanel from '@/components/control-tower/TripOperationalEventsPanel';
import { LocationPicker } from '@/components/maps/LocationPicker';
import type { ResolvedLocation } from '@/lib/geocoding';
import {prepareLoadDispatch,resolveAutomaticStopLocations,stopLocation,assertLoadDispatchDraftCurrent,type LoadDispatchPreparation} from '@/lib/route-planning/loadDispatchPreparation';
import {DispatchDocumentAssignments,assignDispatchDocument} from '@/components/loads/DispatchDocumentAssignments';
import {GeocodingAttribution} from '@/components/maps/GeocodingAttribution';
import {DispatchPendingLocationRelease} from '@/components/loads/DispatchPendingLocationRelease';
import type {RouteStopDraft} from '@/lib/route-planning/routePlanningTypes';
import {DirectLoadDispatch} from '@/components/loads/DirectLoadDispatch';

interface DispatchStopInput {
  planned?: RouteStopDraft;
  destination: string;
  client_id: string;
  fiscal_document_ids: string[];
  location: ResolvedLocation | null;
  location_exception_reason: string;
}

function useLoad(id: string | undefined) {
  useLoadLiveUpdates();
  const { currentTenant } = useTenant();
  return useQuery({
    queryKey: ['load', id, currentTenant?.id],
    queryFn: async () => {
      if (!id || !currentTenant) return null;
      const { data, error } = await supabase
        .from('loads')
        .select('*, vehicles(plate, nickname), drivers(name)')
        .eq('id', id)
        .eq('tenant_id', currentTenant.id)
        .maybeSingle();
      if (error) throw error;
      return data as Load | null;
    },
    enabled: !!id && !!currentTenant,
    refetchInterval: 10000,
    refetchIntervalInBackground: false,
  });
}

function useLoadDocuments(loadId: string | undefined) {
  const { currentTenant } = useTenant();
  const { user } = useAuth();
  return useQuery({
    queryKey: ['load_documents', loadId, currentTenant?.id, user?.id, 'attempt-v1'],
    queryFn: async ({ signal }): Promise<LoadRomaneioDocument[]> => {
      if (!loadId || !currentTenant || !user) return [];
      const { data, error } = await supabase.rpc('get_load_operational_documents', {
        _tenant_id: currentTenant.id, _load_id: loadId,
      }).abortSignal(signal);
      if (error) throw error;
      if (!isRecord(data) || data.tenant_id !== currentTenant.id || data.actor_id !== user.id || data.load_id !== loadId
        || !Array.isArray(data.documents) || !data.documents.every(document => isRecord(document)
          && typeof document.id === 'string' && typeof document.status === 'string' && typeof document.is_historical === 'boolean')) {
        throw new Error('Não foi possível conferir as notas e tentativas desta carga.');
      }
      return data.documents as LoadRomaneioDocument[];
    },
    enabled: !!loadId && !!currentTenant?.id && !!user?.id,
  });
}

function useLoadTripState(loadId: string | undefined) {
  const { currentTenant } = useTenant();
  return useQuery({
    queryKey: ['load_trip_state', loadId, currentTenant?.id],
    queryFn: async (): Promise<CanonicalLoadTripLink[]> => {
      if (!loadId || !currentTenant) return [];
      const { data, error } = await supabase
        .from('dispatch_trip_loads')
        .select(`
          dispatch_trip_id,
          dispatch_trips!dispatch_trip_loads_dispatch_trip_id_fkey(status, actual_start_at)
        `)
        .eq('load_id', loadId)
        .eq('tenant_id', currentTenant.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as unknown as CanonicalLoadTripLink[];
    },
    enabled: !!loadId && !!currentTenant?.id,
  });
}

const STATUS_COLORS: Record<string, string> = {
  delivered: 'bg-success/10 text-success border-success/30',
  in_transit: 'bg-info/10 text-info border-info/30',
  loaded: 'bg-info/10 text-info border-info/30',
  divergent: 'bg-destructive/10 text-destructive border-destructive/30',
  ready: 'bg-primary/10 text-primary border-primary/30',
  loading: 'bg-primary/10 text-primary border-primary/30',
  planned: 'bg-muted text-muted-foreground',
  assembling: 'bg-warning/10 text-warning border-warning/30',
};

export default function LoadDetail() {
  const { user } = useAuth();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { currentTenant } = useTenant();
  const loadQuery = useLoad(id);
  const { data: load, isLoading, refetch } = loadQuery;
  const itemsQuery = useLoadItems(id);
  const items = useMemo(
    () => itemsQuery.isError ? [] : itemsQuery.data ?? [],
    [itemsQuery.data, itemsQuery.isError],
  );
  const documentsQuery = useLoadDocuments(id);
  const documents = documentsQuery.data ?? [];
  const loadTripQuery = useLoadTripState(id);
  const loadTripLinks = loadTripQuery.isError ? [] : loadTripQuery.data ?? [];
  const { data: vehicles = [] } = useVehicles();
  const transitionLoadStatus = useTransitionLoadStatus();
  const dispatchPlan=useDispatchRoutePlan();
  const generateCTe = useGenerateCTe();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState<FreightResult | null>(null);

  // Fetch drivers for dispatch
  const { data: drivers = [] } = useQuery({
    queryKey: ['drivers_for_dispatch', currentTenant?.id],
    queryFn: async () => {
      if (!currentTenant) return [];
      const { data, error } = await supabase
        .from('drivers')
        .select('id, name')
        .eq('tenant_id', currentTenant.id)
        .eq('active', true)
        .order('name');
      if (error) throw error;
      return data || [];
    },
    enabled: !!currentTenant && dispatchOpen,
  });

  const [dispatchForm, setDispatchForm] = useState({
    driver_id: '',
    vehicle_id: '',
    notes: '',
  });
  const [dispatchStops, setDispatchStops] = useState<DispatchStopInput[]>([]);
  const [editingLocationStop, setEditingLocationStop] = useState<number | null>(null);
  const [preparingDispatch,setPreparingDispatch]=useState(false);
  const [dispatchPreparationError,setDispatchPreparationError]=useState('');
  const [preparedDispatch,setPreparedDispatch]=useState<LoadDispatchPreparation|null>(null);
  const preparationAbort=useRef<AbortController|null>(null);
  const preparedScope=useRef<string|null>(null);
  const preparationContext=`${currentTenant?.id}:${user?.id}:${id}`;
  const latestPreparationContext=useRef(preparationContext);latestPreparationContext.current=preparationContext;
  useEffect(()=>{setPreparedDispatch(null);setDispatchStops([]);setDispatchOpen(false);
    return ()=>{preparationAbort.current?.abort();};},[preparationContext]);
  const dispatchDocuments=useMemo(()=>Array.from(new Set(items.map(item=>item.fiscal_document_id)
    .filter((documentId):documentId is string=>Boolean(documentId)))),[items]);

  const populateStopsFromItems = async () => {
    preparationAbort.current?.abort();const controller=new AbortController();preparationAbort.current=controller;
    const context=preparationContext;
    setEditingLocationStop(null);
    preparedScope.current=null;setPreparingDispatch(true);setDispatchPreparationError('');setPreparedDispatch(null);setDispatchStops([]);
    setDispatchForm({driver_id:'',vehicle_id:'',notes:''});
    try {
      if(!load||!currentTenant||!user)throw new Error('Sessão não autenticada');
      const showPlan=(plan:LoadDispatchPreparation)=>{
       if(controller.signal.aborted||latestPreparationContext.current!==context)return;
       setPreparedDispatch(plan);
       setDispatchForm({driver_id:plan.driverId||'',vehicle_id:plan.vehicleId||'',notes:plan.stops[0]?.notes||''});
       setDispatchStops(plan.stops.map(stop=>({planned:stop,destination:stop.destination,client_id:stop.client_id||'',
        fiscal_document_ids:stop.fiscal_document_ids,location:stopLocation(stop),location_exception_reason:stop.location_exception_reason||''})));
      };
      const plan=await prepareLoadDispatch(currentTenant.id,load,items,controller.signal,showPlan);
      if(controller.signal.aborted||latestPreparationContext.current!==context)return;
      preparedScope.current=context;
      showPlan(plan);
    }catch(error){if(!controller.signal.aborted&&latestPreparationContext.current===context)setDispatchPreparationError(getErrorMessage(error));}
    finally{if(!controller.signal.aborted&&latestPreparationContext.current===context)setPreparingDispatch(false);}
  };

  const addStop = () => setDispatchStops(s => [...s, { destination: '', client_id: '',fiscal_document_ids:[], location:null,location_exception_reason:'' }]);
  const pendingLocationCount=dispatchStops.filter(s=>!s.location&&s.location_exception_reason.trim().length<20).length;
  const releasePendingLocations=(reason:string)=>{
    if(!preparedDispatch||!currentTenant||latestPreparationContext.current!==preparationContext||createTrip.isPending||reason.trim().length<20)return;
    preparationAbort.current?.abort();setPreparingDispatch(false);setEditingLocationStop(null);
    preparedScope.current=preparationContext;
    setDispatchStops(previous=>previous.map(stop=>!stop.location&&stop.location_exception_reason.trim().length<20
      ?{...stop,location_exception_reason:reason.trim()}:stop));
  };
  const retryDispatchLocations=async()=>{
    if(!currentTenant||!preparedDispatch||preparingDispatch)return;
    const context=preparationContext,controller=new AbortController();
    preparationAbort.current?.abort();preparationAbort.current=controller;setPreparingDispatch(true);
    setEditingLocationStop(null);
    let locationWarning:string|undefined;
    try{
      const stops=dispatchStops.map((s,index)=>({...s.planned,id:s.planned?.id||`stop-${index}`,
        destination:s.destination,client_id:s.client_id,fiscal_document_ids:s.fiscal_document_ids,
        latitude:s.location?.latitude??null,longitude:s.location?.longitude??null,
        location_source:s.location?.source,location_address:s.planned?.location_address||s.destination,
        location_exception_reason:s.location_exception_reason})) as RouteStopDraft[];
      const resolved=await resolveAutomaticStopLocations(stops,controller.signal,new Set(stops.map(s=>s.client_id||'')),
        undefined,currentTenant.id,message=>{locationWarning=message;});
      if(controller.signal.aborted||latestPreparationContext.current!==context)return;
      setDispatchStops(previous=>previous.map((s,index)=>({...s,location:s.location||stopLocation(resolved[index])})));
      setPreparedDispatch(previous=>previous?{...previous,locationWarning}:previous);
    }catch(error){if(!controller.signal.aborted&&latestPreparationContext.current===context)
      setPreparedDispatch(previous=>previous?{...previous,locationWarning:getErrorMessage(error)}:previous);
    }finally{if(!controller.signal.aborted&&latestPreparationContext.current===context)setPreparingDispatch(false);}
  };
  const removeStop = (idx: number) => {
    setDispatchStops(s => s.filter((_, i) => i !== idx));
    setEditingLocationStop(null);
  };
  const updateStop = (idx: number, field: string, value: string) =>
    setDispatchStops(s => s.map((stop, i) => i === idx ? { ...stop, [field]: value } : stop));

  const createTrip = useMutation({
    mutationFn: async () => {
      if (!load || !currentTenant) throw new Error('Dados insuficientes');
      if(preparedScope.current!==preparationContext||preparingDispatch||dispatchPreparationError||!preparedDispatch)throw new Error('Aguarde a preparação da rota antes de despachar.');
      await assertLoadDispatchDraftCurrent(currentTenant.id,preparedDispatch);
      // Usa exclusivamente a RPC oficial — garante dispatch_trip_loads
      // e dispatch_stop_documents consistentes com o contrato de dados.
      const validStops = dispatchStops;
      if (validStops.length === 0) throw new Error('Adicione pelo menos uma parada');
      if(items.some(item=>!item.fiscal_document_id))throw new Error('Esta carga contém itens manuais. O fluxo de baixa desses itens ainda precisa ser habilitado.');
      if(validStops.some(stop=>!stop.destination.trim() || stop.fiscal_document_ids.length===0))
        throw new Error('Informe o destino e distribua os documentos de cada parada.');
      const invalidLocation=validStops.findIndex(stop=>!stop.location&&stop.location_exception_reason.trim().length<20);
      if(invalidLocation>=0)throw new Error(`Parada ${invalidLocation+1}: confirme o local por endereço/mapa ou registre uma exceção operacional detalhada.`);
      const assigned=validStops.flatMap(stop=>stop.fiscal_document_ids);
      if(assigned.length!==dispatchDocuments.length || new Set(assigned).size!==dispatchDocuments.length
        || dispatchDocuments.some(document=>!assigned.includes(document)))throw new Error('Distribua cada documento exatamente uma vez.');
      const stopsPayload = validStops.map((s, idx) => ({
        id:`stop-${idx}`,recipient_name:s.destination,load_ids:[load.id],invoice_numbers:[],
        total_weight_kg:0,total_volume_m3:0,total_pallet_count:0,total_value:0,service_time_minutes:20,
        priority:0,risk_level:'normal' as const,...s.planned,manual_order:idx+1,notes:idx===0?dispatchForm.notes:s.planned?.notes,
        destination: s.destination,
        client_id: s.client_id || null,
        fiscal_document_ids: s.fiscal_document_ids,
        latitude:s.location?.latitude ?? null,
        longitude:s.location?.longitude ?? null,
        location_source:s.location?.source || 'legacy_coordinates' as const,
        location_address:s.location?.address || s.planned?.location_address || s.destination,
        location_provider:s.location?.provider || null,
        location_accuracy_m:s.location?.accuracy_m ?? null,
        location_confidence:s.location?.confidence ?? null,
        location_audit:s.location?.audit || {},
        location_exception_reason:s.location ? null : s.location_exception_reason,
      }));
      const tripId = await dispatchPlan.dispatchRoute({
          attempt_scope:`load:${load.id}`,
          vehicle_id: dispatchForm.vehicle_id || load.vehicle_id || '',
          driver_id: dispatchForm.driver_id || load.driver_id || '',
          planned_start_at: preparedDispatch.plannedStart||new Date().toISOString(),
          route_name: preparedDispatch.name,
          load_ids: [load.id],
          stops: stopsPayload,
          planning_draft_id:preparedDispatch.draftId||null,
      });
      return { id: tripId };
    },
    onSuccess: () => {
      toast({ title: 'Viagem criada com sucesso' });
      setDispatchOpen(false);
      refetch();
      qc.invalidateQueries({ queryKey: ['loads'] });
    },
    onError: (error: Error) => toast({ title: 'Erro ao despachar', description: error.message, variant: 'destructive' }),
  });

  const vehicle = useMemo(() => {
    if (!load?.vehicle_id) return null;
    return vehicles.find(vehicle => vehicle.id === load.vehicle_id) ?? null;
  }, [load?.vehicle_id, vehicles]);

  // Compute totals from items (source of truth)
  const computedTotals = useMemo(() => ({
    pallets: items.reduce((s, i) => s + i.pallet_count, 0),
    weight: items.reduce((s, i) => s + (i.weight_kg || 0), 0),
    volume: items.reduce((s, i) => s + (i.volume_m3 || 0), 0),
  }), [items]);

  if (isLoading) {
    return <div className="flex items-center justify-center h-64 text-muted-foreground">Carregando carga...</div>;
  }

  if (loadQuery.isError) {
    return (
      <div role="alert" className="flex flex-col items-center justify-center h-64 gap-4 text-center">
        <div>
          <p className="font-medium text-destructive">Não foi possível carregar a carga.</p>
          <p className="text-sm text-muted-foreground">Os dados anteriores foram ocultados; isso não significa que a carga não exista.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate('/loads')}>
            <ArrowLeft className="h-4 w-4 mr-2" /> Voltar para Cargas
          </Button>
          <Button onClick={() => { void loadQuery.refetch(); }}>Tentar novamente</Button>
        </div>
      </div>
    );
  }

  if (!load) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <p className="text-muted-foreground">Carga não encontrada</p>
        <Button variant="outline" onClick={() => navigate('/loads')}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Voltar para Cargas
        </Button>
      </div>
    );
  }

  const tripLink = resolveCanonicalTripLink(loadTripLinks, TRIP_ACTIVE_STATUSES);
  const tripStarted = isDriverTripStarted(
    tripLink?.dispatch_trips?.status,
    tripLink?.dispatch_trips?.actual_start_at,
  );
  const rawNextStatuses = getNextStatuses(load.status, 'load');
  const tripStateConfirmed = !loadTripQuery.isPending && !loadTripQuery.isError;
  const nextStatuses = rawNextStatuses.filter(status => status !== 'in_transit' || (tripStateConfirmed && tripStarted));
  const awaitingTripStart = rawNextStatuses.includes('in_transit') && tripStateConfirmed && !tripStarted;
  const confirmingTripState = rawNextStatuses.includes('in_transit') && loadTripQuery.isPending;
  const palletCapacity = vehicle?.max_pallets;
  const weightCapacity = vehicle?.max_weight_kg;
  const palletPct = palletCapacity ? Math.round((computedTotals.pallets / palletCapacity) * 100) : null;
  const weightPct = weightCapacity ? Math.round((computedTotals.weight / weightCapacity) * 100) : null;

  const handleStatusChange = async (nextStatus: string) => {
    try {
      await transitionLoadStatus.mutateAsync({ id: load.id, status: nextStatus as LoadStatus });
      toast({ title: `Status → ${LOAD_STATUS_LABELS[nextStatus as keyof typeof LOAD_STATUS_LABELS] || nextStatus}` });

      if (nextStatus === 'loaded') {
        try {
          const result = await generateCTe.mutateAsync(load);
          const diag = result?._diagnostics;
          if (diag?.warnings?.length) {
            toast({
              title: 'CT-e gerado com alertas',
              description: diag.warnings.join(' • '),
              variant: 'destructive',
            });
          } else {
            toast({ title: 'CT-e gerado automaticamente' });
          }
        } catch (error: unknown) {
          const message = getErrorMessage(error);
          if (!message.includes('já existe')) {
            toast({ title: 'Erro CT-e', description: message, variant: 'destructive' });
          }
        }
      }
      refetch();
    } catch (error: unknown) {
      toast({ title: 'Erro', description: getErrorMessage(error), variant: 'destructive' });
    }
  };

  const handleGenerateCTe = async () => {
    try {
      const result = await generateCTe.mutateAsync(load);
      const diag = result?._diagnostics;
      if (diag?.warnings?.length) {
        toast({
          title: 'CT-e gerado com alertas',
          description: diag.warnings.join(' • '),
          variant: 'destructive',
        });
      } else {
        toast({ title: 'CT-e gerado com sucesso' });
      }
      setPreviewOpen(false);
      setPreviewResult(null);
    } catch (error: unknown) {
      toast({ title: 'Erro', description: getErrorMessage(error), variant: 'destructive' });
    }
  };

  const openCTePreview = async () => {
    if (!load || !currentTenant) return;
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewResult(null);
    try {
      // Gather NF context (client / payer / destination)
      const { data: nfeDocs, error: nfeError } = await supabase
        .from('fiscal_documents')
        .select('id, value, client_id, recipient_state, recipient_city')
        .eq('load_id', load.id)
        .eq('tenant_id', currentTenant.id)
        .eq('document_type', 'inbound').is('deleted_at', null);
      if (nfeError) throw nfeError;

      const nfeTotalValue = (nfeDocs || []).reduce((sum, document) => sum + (Number(document.value) || 0), 0);
      const refDoc = (nfeDocs || []).find(document => document.client_id) ?? nfeDocs?.[0];
      const clientId = refDoc?.client_id ?? null;

      const totalPallets = items.reduce((sum, item) => sum + (item.pallet_count || 0), 0)
        || load.total_pallet_count || 0;
      const totalWeight = items.reduce((sum, item) => sum + (Number(item.weight_kg) || 0), 0)
        || load.total_weight_kg || 0;

      const r = await calculateFreight({
        tenantId: currentTenant.id,
        clientId,
        sourceDocumentIds: (nfeDocs || []).map(document => document.id),
        destination: load.destination || refDoc?.recipient_city || null,
        destinationState: refDoc?.recipient_state || null,
        destinationMunicipality: refDoc?.recipient_city || null,
        totalValue: nfeTotalValue,
        totalWeight,
        totalPallets,
      });
      setPreviewResult(r);
    } catch (error: unknown) {
      toast({ title: 'Erro na prévia', description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <div className="animate-fade-in space-y-6 w-full">
      {/* Header */}
      <div className="flex items-start gap-4">
        <Button variant="ghost" size="sm" onClick={() => navigate('/loads')} className="mt-1">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-bold text-foreground">
              Carga {formatLoadNumber(load.load_number)}
            </h1>
            <Badge variant="outline" className={STATUS_COLORS[load.status] || 'bg-muted text-muted-foreground'}>
              {LOAD_STATUS_LABELS[load.status as keyof typeof LOAD_STATUS_LABELS] || load.status}
            </Badge>
          </div>
          <div className="flex items-center gap-4 mt-1.5 text-sm text-muted-foreground flex-wrap">
            {load.vehicles && (
              <span className="flex items-center gap-1"><Truck className="h-3.5 w-3.5" /> {load.vehicles.plate}</span>
            )}
            {load.drivers && (
              <span className="flex items-center gap-1"><User className="h-3.5 w-3.5" /> {load.drivers.name}</span>
            )}
            {load.destination && (
              <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {load.origin ? `${load.origin} → ` : ''}{load.destination}</span>
            )}
            <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" /> {new Date(load.created_at).toLocaleDateString('pt-BR')}</span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 flex-wrap shrink-0">
          <Button size="sm" variant="ghost" onClick={() => navigate('/route-planning')} title="Voltar para reanalisar / reimprimir romaneio">
            <RouteIcon className="h-3.5 w-3.5 mr-1" /> Roteirização
          </Button>
          {nextStatuses.map(ns => (
            <Button key={ns} size="sm" variant={ns === 'in_transit' ? 'default' : 'outline'} onClick={() => handleStatusChange(ns)} disabled={transitionLoadStatus.isPending}>
              <ArrowRight className="h-3 w-3 mr-1" />
              {LOAD_STATUS_LABELS[ns as keyof typeof LOAD_STATUS_LABELS] || ns}
            </Button>
          ))}
          {awaitingTripStart ? (
            <p role="status" className="basis-full text-xs text-muted-foreground">
              {tripLink
                ? 'A saída será registrada pelo motorista ao iniciar a viagem.'
                : 'Crie uma viagem antes de colocar a carga em trânsito.'}
            </p>
          ) : null}
          {confirmingTripState ? (
            <p role="status" className="basis-full text-xs text-muted-foreground">
              Confirmando o vínculo da carga com a viagem…
            </p>
          ) : null}
          {['loaded', 'in_transit', 'delivered'].includes(load.status) && (
            <Button size="sm" variant="outline" onClick={openCTePreview} disabled={generateCTe.isPending}>
              <FileText className="h-3 w-3 mr-1" /> CT-e
            </Button>
          )}
          {['ready', 'loaded', 'loading'].includes(load.status) && !load.trip_id && (
            <><DirectLoadDispatch load={load} disabled={createTrip.isPending}
              refresh={async()=>{const [freshLoad,freshItems]=await Promise.all([refetch(),itemsQuery.refetch()]);
                if(freshLoad.error||freshItems.error||!freshLoad.data||!freshItems.data)throw new Error('Não foi possível atualizar a carga e as notas. Tente novamente.');
                return {load:freshLoad.data,items:freshItems.data};}}
              onConfirmed={()=>{toast({title:'Carga despachada com sucesso'});void refetch();void qc.invalidateQueries({queryKey:['loads']});}}/>
            <Dialog open={dispatchOpen} onOpenChange={(v) => { setDispatchOpen(v); if (v) void populateStopsFromItems(); else preparationAbort.current?.abort(); }}>
              <DialogTrigger asChild>
                <Button 
                  size="sm" 
                  disabled={itemsQuery.isPending||itemsQuery.isError||createTrip.isPending || documentsQuery.isPending || !!documentsQuery.error}
                >
                  <RouteIcon className="h-3 w-3 mr-1" /> Revisar despacho
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle>Despachar Carga {formatLoadNumber(load.load_number)}</DialogTitle>
                  <DialogDescription>As paradas e notas são preenchidas automaticamente. Confira motorista, veículo e eventuais endereços pendentes.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                  {preparingDispatch?<p role="status">{preparedDispatch?'Notas distribuídas. Consultando os locais de entrega, um endereço por vez…':'Carregando a roteirização e distribuindo as notas…'}</p>:null}
                  {preparedDispatch?.locationWarning?<p role="alert" className="text-sm text-amber-700">{preparedDispatch.locationWarning}</p>:null}
                  {dispatchPreparationError?<div role="alert"><p>{dispatchPreparationError}</p><Button variant="outline" onClick={()=>void populateStopsFromItems()}>Tentar novamente</Button><Button variant="link" onClick={()=>navigate('/route-planning')}>Abrir Roteirização</Button></div>:null}
                  {preparedDispatch?<div className="space-y-2"><p className="text-xs text-muted-foreground">{preparedDispatch.draftId?'Planejamento salvo carregado.':'Paradas montadas automaticamente pelas notas.'} {pendingLocationCount} local(is) pendente(s) de revisão.</p>
                    {pendingLocationCount>0&&!preparingDispatch?<><p role="status" className="text-sm">Falta confirmar {pendingLocationCount} parada(s). Confira os locais ou autorize o despacho com localização pendente abaixo.</p>
                      <Button variant="outline" onClick={()=>void retryDispatchLocations()}>Consultar novamente locais pendentes</Button></>:null}</div>:null}
                  {preparedDispatch?<DispatchPendingLocationRelease count={pendingLocationCount} disabled={createTrip.isPending||!!dispatchPreparationError}
                    onRelease={releasePendingLocations}/>:null}
                  {dispatchStops.some(stop=>!stop.location&&stop.location_exception_reason.trim().length>=20)?<p role="status" className="text-sm text-amber-700">
                    {dispatchStops.filter(stop=>!stop.location&&stop.location_exception_reason.trim().length>=20).length} parada(s) liberada(s) com localização pendente. A justificativa será registrada ao criar a viagem.
                  </p>:null}
                  <div>
                    <Label htmlFor="dispatch-driver" className="text-xs">Motorista</Label>
                    <Select
                      disabled={preparingDispatch}
                      value={dispatchForm.driver_id || load.driver_id || ''}
                      onValueChange={v => setDispatchForm(f => ({ ...f, driver_id: v }))}
                    >
                      <SelectTrigger id="dispatch-driver" className="h-9"><SelectValue placeholder="Selecionar motorista" /></SelectTrigger>
                      <SelectContent>
                        {drivers.map((driver) => (
                          <SelectItem key={driver.id} value={driver.id}>{driver.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="dispatch-vehicle" className="text-xs">Veículo</Label>
                    <Select
                      disabled={preparingDispatch}
                      value={dispatchForm.vehicle_id || load.vehicle_id || ''}
                      onValueChange={v => setDispatchForm(f => ({ ...f, vehicle_id: v }))}
                    >
                      <SelectTrigger id="dispatch-vehicle" className="h-9"><SelectValue placeholder="Selecionar veículo" /></SelectTrigger>
                      <SelectContent>
                        {vehicles.map((vehicleOption) => (
                          <SelectItem key={vehicleOption.id} value={vehicleOption.id}>{vehicleOption.plate}{vehicleOption.nickname ? ` (${vehicleOption.nickname})` : ''}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Multi-stop section */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <Label className="text-xs">Paradas ({dispatchStops.length})</Label>
                      <Button type="button" variant="ghost" size="sm" className="h-6 text-[10px]" onClick={addStop} disabled={preparingDispatch||!!dispatchPreparationError}>
                        + Parada
                      </Button>
                    </div>
                    <div className="space-y-2">
                      {dispatchStops.map((stop, idx) => (
                        <div key={idx} className="space-y-2 rounded-md border p-2">
                          <div className="flex items-center gap-2">
                            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-bold shrink-0">
                              {idx + 1}
                            </div>
                            <Input
                              aria-label={`Destino parada ${idx+1}`}
                              value={stop.destination}
                              disabled={preparingDispatch}
                              onChange={e => setDispatchStops(previous=>previous.map((item,n)=>n===idx
                                ? {...item,destination:e.target.value,planned:item.planned?{...item.planned,location_address:e.target.value}:undefined,location:null}:item))}
                              placeholder={`Destino parada ${idx + 1}`}
                              className="h-8 text-xs"
                            />
                            {dispatchStops.length > 1 && (
                              <Button type="button" disabled={preparingDispatch} variant="ghost" size="sm" aria-label={`Remover parada ${idx+1}`} className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive" onClick={() => removeStop(idx)}>
                                ×
                              </Button>
                            )}
                          </div>
                          <div className="space-y-2 pl-7">
                            {stop.planned?.location_address?<p className="text-xs text-muted-foreground">{stop.planned.location_address}</p>:null}
                            <Button type="button" size="sm" variant="outline" disabled={preparingDispatch}
                              onClick={()=>setEditingLocationStop(current=>current===idx?null:idx)}>
                              {stop.location ? 'Local verificado — revisar' : 'Confirmar endereço ou ponto no mapa'}
                            </Button>
                            {editingLocationStop===idx?<div className="pt-1">
                              <LocationPicker tenantId={currentTenant?.id || ''} idPrefix={`dispatch-stop-${idx}`}
                                address={stop.planned?.location_address||stop.destination} value={stop.location}
                                onAddressChange={value=>setDispatchStops(previous=>previous.map((item,n)=>n===idx
                                  ? {...item,planned:item.planned?{...item.planned,location_address:value}:undefined,destination:item.planned?item.destination:value,location:null}:item))}
                                onChange={location=>setDispatchStops(previous=>previous.map((item,n)=>n===idx
                                  ? {...item,location,location_exception_reason:''}:item))}/>
                            </div>:null}
                          </div>
                          {!stop.location?<div className="space-y-1 pl-7">
                            <Label htmlFor={`dispatch-stop-exception-${idx}`} className="text-xs">Exceção operacional (mínimo 20 caracteres)</Label>
                            <Textarea id={`dispatch-stop-exception-${idx}`} rows={2} maxLength={1000} disabled={preparingDispatch}
                              value={stop.location_exception_reason}
                              onChange={event=>updateStop(idx,'location_exception_reason',event.target.value)}
                              placeholder="Justifique por que esta parada pode ser despachada sem localização verificada."/>
                          </div>:null}
                        </div>
                      ))}
                    </div>
                  </div>

                  <GeocodingAttribution providers={dispatchStops.map(stop=>stop.location?.provider)}/>
                  {preparedDispatch?<DispatchDocumentAssignments stops={dispatchStops} disabled={preparingDispatch}
                    documents={dispatchDocuments.map(documentId=>({id:documentId,label:documents.find(document=>document.id===documentId)?.invoice_number||documentId.slice(0,8)}))}
                    onAssign={(documentId,value)=>setDispatchStops(previous=>assignDispatchDocument(previous,documentId,value))}/>:null}
                  <div>
                    <Label htmlFor="dispatch-notes" className="text-xs">Observações da primeira parada</Label>
                    <Textarea
                      id="dispatch-notes"
                      disabled={preparingDispatch}
                      rows={2}
                      value={dispatchForm.notes}
                      onChange={e => setDispatchForm(f => ({ ...f, notes: e.target.value }))}
                      className="text-sm"
                    />
                  </div>
                  <Button
                    className="w-full"
                    onClick={() => createTrip.mutate()}
                    disabled={preparingDispatch||pendingLocationCount>0||!!dispatchPreparationError||!preparedDispatch||createTrip.isPending || documentsQuery.isPending || !!documentsQuery.error || (load.status === 'loading' && !!load.trip_id)}
                  >
                    {createTrip.isPending ? 'Despachando...' : 
                     (load.status === 'loading' && !!load.trip_id) ? 'Carga já despachada' : 
                     `Criar Viagem com ${dispatchStops.filter(s => s.destination.trim()).length} Parada(s)`}
                  </Button>
                </div>
              </DialogContent>
            </Dialog></>
          )}
        </div>
      </div>

      <DispatchRecoveryPanel loadId={load.id} onConfirmed={()=>{
        setDispatchOpen(false);void refetch();toast({title:'Despacho confirmado'});
      }}/>
      {loadTripQuery.isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p>Não foi possível confirmar o vínculo entre carga e viagem. A transição para em trânsito permanece bloqueada.</p>
          <Button variant="outline" onClick={() => { void loadTripQuery.refetch(); }}>Tentar novamente</Button>
        </div>
      )}
      {itemsQuery.isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p>Não foi possível carregar os itens da carga. Totais vazios não serão considerados confirmados.</p>
          <Button variant="outline" onClick={() => { void itemsQuery.refetch(); }}>Tentar novamente</Button>
        </div>
      )}
      {tripLink && <TripOperationalEventsPanel tripId={tripLink.dispatch_trip_id} />}
      {/* Capacity summary */}
      {vehicle && (palletCapacity || weightCapacity) && (
        <Card>
          <CardContent className="py-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Paletes</span>
                <div className="text-lg font-bold">{computedTotals.pallets}{palletCapacity ? <span className="text-sm font-normal text-muted-foreground"> / {palletCapacity}</span> : ''}</div>
                {palletPct !== null && (
                  <div className="flex items-center gap-2 mt-1">
                    <Progress aria-label="Ocupação de paletes da carga" aria-valuetext={`${palletPct}%`} value={Math.min(palletPct, 100)} className={cn("h-1.5", palletPct > 100 && '[&>div]:bg-destructive')} />
                    <span className={cn("text-xs", palletPct > 100 ? 'text-destructive font-bold' : 'text-muted-foreground')}>{palletPct}%</span>
                    {palletPct > 100 && <AlertTriangle className="h-3 w-3 text-destructive" />}
                  </div>
                )}
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Peso</span>
                <div className="text-lg font-bold">{computedTotals.weight.toLocaleString('pt-BR')} <span className="text-sm font-normal text-muted-foreground">kg{weightCapacity ? ` / ${weightCapacity}` : ''}</span></div>
                {weightPct !== null && (
                  <div className="flex items-center gap-2 mt-1">
                    <Progress aria-label="Ocupação de peso da carga" aria-valuetext={`${weightPct}%`} value={Math.min(weightPct, 100)} className={cn("h-1.5", weightPct > 100 && '[&>div]:bg-destructive')} />
                    <span className={cn("text-xs", weightPct > 100 ? 'text-destructive font-bold' : 'text-muted-foreground')}>{weightPct}%</span>
                  </div>
                )}
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Itens</span>
                <div className="text-lg font-bold">{items.length}</div>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Veículo</span>
                <div className="text-sm font-medium mt-0.5">{vehicle.plate}{vehicle.nickname ? ` (${vehicle.nickname})` : ''}</div>
                {vehicle.body_type && <Badge variant="outline" className="text-[10px] mt-1">{vehicle.body_type}</Badge>}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Cabeçalho com abas (Romaneio de Expedição) */}
      {documentsQuery.error ? <div role="alert" className="rounded border p-4">
        {getErrorMessage(documentsQuery.error, 'Não foi possível carregar as notas desta carga.')}
        <Button variant="outline" onClick={() => void documentsQuery.refetch()}>Tentar novamente</Button>
      </div> : documentsQuery.isPending ? <p role="status">Carregando notas e tentativas da carga…</p> : <LoadRomaneioTabs
        load={load}
        documents={documents}
        items={items}
        onSaved={() => { refetch(); qc.invalidateQueries({ queryKey: ['load_documents', load.id] }); }}
      />}

      {/* CT-e Freight Preview Dialog */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4" /> Prévia do CT-e — Carga {formatLoadNumber(load.load_number)}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Confira a regra/tabela aplicada e o valor do frete calculado antes de gerar o CT-e.
            </p>
            {previewLoading ? (
              <div className="text-sm text-muted-foreground py-8 text-center">Calculando frete...</div>
            ) : previewResult ? (
              <FreightBreakdownPanel
                breakdown={previewResult.breakdown}
                finalValue={previewResult.value}
                success={previewResult.success}
                error={previewResult.error}
              />
            ) : null}
            <div className="flex gap-2 justify-end pt-2 border-t">
              <Button variant="ghost" onClick={() => setPreviewOpen(false)}>Cancelar</Button>
              <Button
                onClick={handleGenerateCTe}
                disabled={generateCTe.isPending || previewLoading}
              >
                <FileText className="h-4 w-4 mr-2" />
                {generateCTe.isPending ? 'Gerando...' : 'Confirmar e Gerar CT-e'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function cn(...classes: (string | boolean | undefined)[]) {
  return classes.filter(Boolean).join(' ');
}

import { LoadPhotoSupplements } from '@/components/driver/LoadPhotoSupplements';
import {driverLoadSections} from '@/lib/driver/driverLoadSections';
import { ListFilterBar } from '@/components/ui/list-filter-bar';
import { useState } from 'react';
import {useNavigate} from 'react-router-dom';
import { useCurrentDriver } from '@/hooks/useCurrentDriver';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDriverLoadHistory } from '@/hooks/useDriverLoadHistory';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Package, MapPin, Truck, ArrowRight, Calendar, Info, AlertCircle, RefreshCcw, AlertTriangle } from 'lucide-react';
import { LOAD_STATUS_LABELS, LOAD_ACTIVE_STATUSES, type LoadStatus } from '@/lib/status/loadStatus';
import { useDriverTripActions } from '@/hooks/useDriverTripActions';
import { hasDriverLoadTransitMismatch, isDriverTripStarted, resolveCanonicalTripLink } from '@/lib/driverTrip';
import { TRIP_ACTIVE_STATUSES } from '@/lib/status';
import DriverLoadNotes from '@/components/driver/DriverLoadNotes';

export default function DriverLoads() {
  const navigate=useNavigate();
  const [tab,setTab]=useState<'current'|'history'>('current');
  const [historyWeek,setHistoryWeek]=useState('all');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const debouncedSearch = useDebouncedValue(search, 300);
  const {
    data: driver,
    isLoading: driverLoading,
    isError: driverFailed,
    refetch: refetchDriver,
  } = useCurrentDriver();
  const { accessTrip, isStartingTrip } = useDriverTripActions();

  const loadHistory = useDriverLoadHistory({
    driverId: driver?.id,
    search: debouncedSearch,
    status: status === 'all' ? null : status as LoadStatus,
  });
  const {
    isLoading: loadsLoading,
    isError: loadsFailed,
    refetch: refetchLoads,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = loadHistory;

  const loads = loadHistory.data?.items ?? [];
  const sections=driverLoadSections(loads,new Date(),historyWeek);
  const visibleLoads=tab==='history'?sections.history:[...sections.current,...sections.previous];
  const loading = driverLoading || loadsLoading;
  const failed = driverFailed || loadsFailed;

  const retry = async () => {
    await Promise.all([refetchDriver(), refetchLoads()]);
  };

  return (
    <div className="space-y-4 pb-20"><LoadPhotoSupplements />
      <div>
        <h1 className="text-lg font-bold">Minhas Cargas</h1>
        <p className="text-sm text-muted-foreground">Suas cargas e pendências. Cargas concluídas sem pendências ficam registradas no painel administrativo.</p>
      </div>

      <div role="tablist" aria-label="Viagens do motorista" className="grid grid-cols-2 gap-2">
        <Button role="tab" aria-selected={tab==='current'} variant={tab==='current'?'default':'outline'} onClick={()=>{setTab('current');setStatus('all');}}>Atuais</Button>
        <Button role="tab" aria-selected={tab==='history'} variant={tab==='history'?'default':'outline'} onClick={()=>{setTab('history');setStatus('all');}}>Histórico</Button>
      </div>
      {tab==='history'&&<label className="block text-sm">Semana da carga<select aria-label="Semana da carga" className="ml-2 rounded border p-2" value={historyWeek} onChange={event=>setHistoryWeek(event.target.value)}><option value="all">Todas as semanas</option><option value="current">Esta semana</option><option value="previous">Semana passada</option></select></label>}
      {!failed && <ListFilterBar activeCount={Number(Boolean(search)) + Number(status !== 'all')} onReset={() => { setSearch(''); setStatus('all'); }} resultCount={visibleLoads.length} loading={loading} description={hasNextPage ? 'Há mais cargas neste filtro.' : 'Histórico consultado até o fim.'} fields={[
        { key: 'search', label: 'Buscar carga', type: 'search', placeholder: 'Número, destino, origem ou placa', value: search, onChange: setSearch },
        { key: 'status', label: 'Situação da carga', value: status, onChange: setStatus, options: [{ value: 'all', label: 'Todas as cargas' }, ...Object.entries(LOAD_STATUS_LABELS).map(([value, label]) => ({ value, label }))] },
      ]} />}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 w-full animate-pulse bg-muted rounded-xl" />
          ))}
        </div>
      ) : failed ? (
        <Card role="alert" className="border-destructive/40">
          <CardContent className="py-10 text-center space-y-3">
            <AlertCircle className="h-10 w-10 text-destructive mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium">Não foi possível carregar suas cargas</p>
              <p className="text-xs text-muted-foreground">
                Confira sua conexão e tente novamente. Nenhum dado foi tratado como vazio.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void retry()}>
              <RefreshCcw className="h-3.5 w-3.5 mr-1.5" />
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      ) : visibleLoads.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-3">
            <Package className="h-10 w-10 text-muted-foreground mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium">Nenhuma carga encontrada</p>
              <p className="text-xs text-muted-foreground">
                {search || status !== 'all' ? 'Limpe os filtros para ver todas as suas cargas.' : 'As cargas atribuídas a você pela operação aparecerão aqui.'}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleLoads.map((load,index) => {
            const tripLink = resolveCanonicalTripLink(load.dispatch_trip_loads, TRIP_ACTIVE_STATUSES);
            const reviewTrip=resolveCanonicalTripLink(load.dispatch_trip_loads,[...TRIP_ACTIVE_STATUSES,'completed']);
            const tripStatus = tripLink?.dispatch_trips?.status ?? null;
            const tripStarted = isDriverTripStarted(
              tripStatus,
              tripLink?.dispatch_trips?.actual_start_at,
            );
            const transitMismatch = hasDriverLoadTransitMismatch(load.status, tripLink);

            return (
            <div key={load.id}>
            {tab==='current'&&index===0&&sections.current.length>0&&<h2 className="mb-2 font-semibold">Viagens atuais</h2>}
            {tab==='current'&&index===sections.current.length&&sections.previous.length>0&&<h2 className="mb-2 pt-3 font-semibold text-amber-700">Pendências anteriores</h2>}
            <Card className={tab==='current'&&index===0&&sections.current.length>0?'overflow-hidden border-primary shadow-md':'overflow-hidden'}>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                      <Package className="h-4 w-4 text-primary" />
                    </div>
                    <span className="font-bold text-sm">Carga {load.load_number}</span>
                  </div>
                  <Badge variant={load.status === 'in_transit' && !transitMismatch ? 'default' : 'secondary'} className="text-[10px] uppercase">
                    {transitMismatch
                      ? 'Revisão operacional'
                      : (LOAD_STATUS_LABELS[load.status as keyof typeof LOAD_STATUS_LABELS] || load.status)}
                  </Badge>
                </div>

                <div className="space-y-2 text-xs text-muted-foreground">
                  <div className="flex items-start gap-2">
                    <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-medium text-foreground">{load.origin || 'Origem não informada'}</span>
                      <ArrowRight className="h-3 w-3" />
                      <span className="font-medium text-foreground">{load.destination || 'Destino não informado'}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-y-2 pt-1 border-t border-border/50">
                    <div className="flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5" />
                      <span>{load.vehicles?.plate || 'S/ Veículo'}</span>
                    </div>
                    {load.scheduled_load_at && (
                      <div className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>{new Date(load.scheduled_load_at).toLocaleDateString('pt-BR')}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5" />
                      <span>{load.total_pallet_count || 0} pallets</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5 opacity-0" />
                      <span>{Number(load.total_weight_kg || 0).toLocaleString('pt-BR')} kg</span>
                    </div>
                  </div>

                  {transitMismatch ? (
                    <p role="status" className="flex items-start gap-1.5 text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                      Carga e viagem têm registros divergentes. Confirme o início histórico com a operação.
                    </p>
                  ) : null}

                  {load.status && (LOAD_ACTIVE_STATUSES as readonly string[]).includes(load.status) && tripLink && (
                    <Button 
                      size="sm" 
                      className="w-full mt-2" 
                      disabled={isStartingTrip || transitMismatch}
                      onClick={() => accessTrip(
                        tripLink.dispatch_trip_id,
                        tripStatus,
                        tripLink.dispatch_trips?.actual_start_at,
                        load.status,
                      )}
                    >
                      {transitMismatch ? 'Revisão operacional necessária' : tripStarted ? 'Abrir entregas' : 'Conferir carga e iniciar'}
                    </Button>
                  )}
                </div>
                {reviewTrip?.dispatch_trips?.actual_start_at&&<Button variant="outline" className="w-full" onClick={()=>navigate(`/driver/deliveries?trip=${reviewTrip.dispatch_trip_id}`)}>Revisar baixas das entregas</Button>}
                <DriverLoadNotes
                  loadId={load.id}
                  loadNumber={load.load_number}
                  vehiclePlate={load.vehicles?.plate}
                  driverName={driver?.name}
                />
              </CardContent>
            </Card></div>
            );
          })}
          {hasNextPage && (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={isFetchingNextPage}
              onClick={() => { void fetchNextPage(); }}
            >
              {isFetchingNextPage ? 'Carregando mais cargas…' : 'Carregar mais cargas'}
            </Button>
          )}
        </div>
      )}
      {!loading&&!failed&&visibleLoads.length===0&&hasNextPage&&<Button className="w-full" variant="outline" disabled={isFetchingNextPage} onClick={()=>void fetchNextPage()}>Buscar mais cargas neste período</Button>}
    </div>
  );
}

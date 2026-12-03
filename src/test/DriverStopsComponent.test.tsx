import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DriverStops from '@/pages/driver/DriverStops';

const mocks=vi.hoisted(()=>({
  stop:{} as Record<string,unknown>,tripStatus:'in_transit',started:true,selected:null as string|null,
  activeTrip:null as Record<string,unknown>|null, driver:{id:'driver',tenant_id:'tenant',active:true},
  driverPending:false,driverError:null as unknown,readError:null as unknown,
  rpc:vi.fn(),location:vi.fn(),submit:vi.fn(),invalidate:vi.fn(),toast:vi.fn(),navigate:vi.fn(),eq:vi.fn(),
}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'actor'}})}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'tenant'}})}));
vi.mock('@/hooks/useCurrentDriver',()=>({
  useCurrentDriver:()=>({data:mocks.driverPending?undefined:mocks.driver,isLoading:mocks.driverPending,error:mocks.driverError,refetch:vi.fn()}),
  useActiveTrip:()=>({data:mocks.activeTrip,refetch:vi.fn()}),
}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:mocks.toast})}));
vi.mock('react-router-dom',()=>({useNavigate:()=>mocks.navigate,useSearchParams:()=>[
  new URLSearchParams(mocks.selected?{trip:mocks.selected}:{}),vi.fn()]}));
vi.mock('@/lib/driverLocation',()=>({getCurrentDriverLocation:mocks.location}));
vi.mock('@/hooks/useDriverOperationalOffline',()=>({useDriverOperationalOffline:()=>({commands:[],submit:mocks.submit})}));
vi.mock('@/lib/driver/driverDeliverySubmission',async original=>({
  ...await original<typeof import('@/lib/driver/driverDeliverySubmission')>(),invalidateDeliveryQueries:mocks.invalidate,
}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{
  rpc:mocks.rpc,
  from:(table:string)=>{
    const query={select:()=>query,eq:(...args:unknown[])=>{mocks.eq(table,...args);return query;},order:()=>query,maybeSingle:()=>query,
      then:(resolve:(value:unknown)=>unknown)=>Promise.resolve({data:table==='dispatch_stops'?[mocks.stop]:{
        id:'selected-trip',tenant_id:'tenant',driver_id:'driver',status:mocks.tripStatus,
        actual_start_at:mocks.started?'2026-08-29T10:00:00Z':null,dispatch_trip_loads:[],vehicles:null,
      },error:mocks.readError}).then(resolve)};
    return query;
  },
  channel:()=>{const channel={on:()=>channel,subscribe:()=>channel};return channel;},removeChannel:vi.fn(),
}}));
let client:QueryClient;
beforeEach(()=>{
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  vi.clearAllMocks();mocks.tripStatus='in_transit';mocks.started=true;mocks.selected=null;mocks.driverPending=false;
  mocks.driverError=null;mocks.readError=null;
  mocks.stop={id:'stop',status:'arrived',destination:'Rua QA',actual_arrival_at:'2026-08-29T12:00:00Z',actual_departure_at:null,
    clients:{company_name:'Cliente QA'}};
  mocks.rpc.mockResolvedValue({data:'event',error:null});
  mocks.location.mockResolvedValue({latitude:-15.8,longitude:-43.3,accuracyM:10});
  mocks.submit.mockResolvedValue({queued:false,state:'confirmed'});
  mocks.invalidate.mockImplementation(async()=>{await client.invalidateQueries({queryKey:['driver_stops']});});
  client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
});
afterEach(()=>{cleanup();client.clear();});
const renderPage=()=>{
  mocks.activeTrip=mocks.driverPending?null:{id:'trip',status:mocks.tripStatus,
    actual_start_at:mocks.started?'2026-08-29T10:00:00Z':null,loads:{load_number:'1012'}};
  return render(<QueryClientProvider client={client}><DriverStops/></QueryClientProvider>);
};

describe('driver stops rendered frontend',()=>{
  it('waits for driver lookup rather than showing no active trip',()=>{
    mocks.driverPending=true;renderPage();expect(screen.getByRole('status',{name:'Carregando viagem'})).toBeInTheDocument();
    expect(screen.queryByText('Nenhuma viagem ativa')).not.toBeInTheDocument();
  });
  it('shows a plain driver lookup error',async()=>{
    mocks.driverError={message:'Motorista indisponível'};renderPage();
    expect(await screen.findByText('Motorista indisponível')).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Tentar novamente'})).toBeInTheDocument();
  });
  it('scopes explicit-trip and stop reads to tenant and driver',async()=>{
    mocks.selected='selected-trip';renderPage();await screen.findAllByText('Cliente QA');
    expect(mocks.eq).toHaveBeenCalledWith('dispatch_trips','id','selected-trip');
    expect(mocks.eq).toHaveBeenCalledWith('dispatch_trips','driver_id','driver');
    expect(mocks.eq).toHaveBeenCalledWith('dispatch_trips','tenant_id','tenant');
    expect(mocks.eq).toHaveBeenCalledWith('dispatch_stops','tenant_id','tenant');
    expect(mocks.eq).toHaveBeenCalledWith('dispatch_stops','dispatch_trip_id','selected-trip');
  });
  it.each(['pending','planned','arriving'])('offers manual arrival for %s stops without GPS',async status=>{
    mocks.stop={...mocks.stop,status,actual_arrival_at:null};renderPage();
    fireEvent.click(await screen.findByRole('button',{name:'Cheguei'}));
    await waitFor(()=>expect(mocks.submit).toHaveBeenCalledWith(expect.objectContaining({kind:'arrival',aggregateId:'trip',
      payload:expect.objectContaining({trip_id:'trip',stop_id:'stop',latitude:null,longitude:null,accuracy_m:null})})));
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('surfaces a GPS/geofence rejection and permits an identical retry',async()=>{
    mocks.stop={...mocks.stop,status:'pending',actual_arrival_at:null};
    mocks.submit.mockRejectedValueOnce(new Error('Você está fora do raio permitido para esta parada'));
    renderPage();fireEvent.click(await screen.findByRole('button',{name:'Cheguei'}));
    await waitFor(()=>expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      description:'Você está fora do raio permitido para esta parada',variant:'destructive',
    })));
    fireEvent.click(screen.getByRole('button',{name:'Cheguei'}));
    await waitFor(()=>expect(mocks.submit).toHaveBeenCalledTimes(2));
    expect(mocks.submit.mock.calls[1]).toEqual(mocks.submit.mock.calls[0]);
  });
  it('disables departure before a real start and before arrival',async()=>{
    mocks.started=false;renderPage();expect(await screen.findByRole('button',{name:'Registrar saída'})).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Inicie a viagem');expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('does not enable departure based only on an arrived label',async()=>{
    mocks.stop.actual_arrival_at=null;renderPage();expect(await screen.findByRole('button',{name:'Registrar saída'})).toBeDisabled();
  });
  it('records departure through the compatible API and refreshes interconnected queries',async()=>{
    mocks.submit.mockImplementation(async()=>{mocks.stop={...mocks.stop,actual_departure_at:'2026-08-29T12:30:00Z'};return {queued:false,state:'confirmed'};});
    renderPage();fireEvent.click(await screen.findByRole('button',{name:'Registrar saída'}));
    expect(await screen.findByText('Saída registrada')).toBeInTheDocument();
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    expect(mocks.submit).toHaveBeenCalledWith({kind:'departure',aggregateId:'trip',payload:{trip_id:'trip',stop_id:'stop',notes:null}});
    expect(mocks.invalidate).toHaveBeenCalled();
    expect(screen.queryByRole('button',{name:'Registrar saída'})).not.toBeInTheDocument();
    expect(screen.getByText(/Registrar saída não conclui a entrega/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Registrar resultado da entrega'}));
    expect(mocks.navigate).toHaveBeenCalledWith('/driver/deliveries?trip=trip');
  });
  it('surfaces a backend error and permits an identical retry',async()=>{
    mocks.submit.mockRejectedValueOnce(new Error('Registre a chegada antes da saída'));
    renderPage();fireEvent.click(await screen.findByRole('button',{name:'Registrar saída'}));
    await waitFor(()=>expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({description:'Registre a chegada antes da saída'})));
    fireEvent.click(screen.getByRole('button',{name:'Registrar saída'}));
    await waitFor(()=>expect(mocks.submit).toHaveBeenCalledTimes(2));
    expect(mocks.submit.mock.calls[1]).toEqual(mocks.submit.mock.calls[0]);
  });
  it('does not offer mutations or describe refusal as successful delivery',async()=>{
    mocks.stop.status='refused';renderPage();expect(await screen.findByText('Recusada')).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Registrar saída'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Cheguei'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Registrar resultado da entrega'})).not.toBeInTheDocument();
  });
});

describe('stop arrival and departure calendar dates', () => {
  it('renders dates for events on different days and months', async () => {
    mocks.stop.actual_departure_at = '2026-10-06T12:30:00Z';
    renderPage(); await screen.findAllByText('Cliente QA');
    const arrival = new Date(String(mocks.stop.actual_arrival_at)).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const departure = new Date(String(mocks.stop.actual_departure_at)).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    expect(screen.getByText(/Chegada:/)).toHaveTextContent('Chegada: ' + arrival + ' · Saída: ' + departure);
  });
  it('follows the user timezone across a year boundary', async () => {
    mocks.stop.actual_arrival_at = '2027-01-01T01:30:00Z';
    mocks.stop.actual_departure_at = '2027-01-01T03:30:00Z';
    renderPage(); await screen.findAllByText('Cliente QA');
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const expected = zone === 'America/Sao_Paulo'
      ? ['31/12/2026, 22:30', '01/01/2027, 00:30']
      : ['01/01/2027, 01:30', '01/01/2027, 03:30'];
    expect(['UTC', 'America/Sao_Paulo']).toContain(zone);
    const text = screen.getByText(/Chegada:/);
    expect(text).toHaveTextContent('Chegada: ' + expected[0] + ' · Saída: ' + expected[1]);
  });
  it('omits departure when it has not occurred', async () => {
    renderPage(); await screen.findAllByText('Cliente QA');
    expect(screen.getByText(/Chegada:/)).not.toHaveTextContent('Saída:');
  });
});

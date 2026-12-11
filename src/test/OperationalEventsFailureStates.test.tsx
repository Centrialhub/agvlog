import { cleanup, render, screen,waitFor,fireEvent,within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import OperationalEvents from '@/pages/OperationalEvents';

const state = vi.hoisted(() => ({
  global: {} as Record<string, unknown>,
  filtered: {} as Record<string, unknown>,
  invalidateQueries: vi.fn(),
  toast: vi.fn(),
  detail:{} as Record<string,unknown>,
}));
vi.mock('@/hooks/useDriverOccurrenceAlerts',()=>({useDriverOccurrenceDetail:()=>state.detail}));

vi.mock('@/hooks/useOperationalEvents', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useOperationalEvents')>();
  return {
    ...actual,
    useOperationalEvents: () => state.global,
    useOperationalEventsFiltered: () => state.filtered,
    useCreateOperationalEvent: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useUpdateOperationalEvent: () => ({ isPending: false, mutateAsync: vi.fn() }),
  };
});
vi.mock('@/hooks/useLoads', () => ({ useLoads: () => ({ data: [] }) }));
vi.mock('@/hooks/useClients', () => ({ useClients: () => ({ data: [] }) }));
vi.mock('@/hooks/useTenant', () => ({ useTenant: () => ({ currentTenant: { id: 'tenant-1' } }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'actor-1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/components/driver/DriverConversation', () => ({
  DriverConversation: () => null,
  EventConversation: () => null,
}));
vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-query')>();
  return {
    ...actual,
    useQuery: () => ({ data: [] }),
    useQueryClient: () => ({ invalidateQueries: state.invalidateQueries }),
  };
});
vi.mock('@/integrations/supabase/client', () => {
  const channel = {
    on: vi.fn(() => channel),
    subscribe: vi.fn(() => channel),
  };
  return {
    supabase: {
      channel: vi.fn(() => channel),
      removeChannel: vi.fn(),
    },
  };
});

// JSDOM has no layout observer; charts are outside the table filtering contract.
beforeAll(()=>vi.stubGlobal('ResizeObserver',class {observe(){} unobserve(){} disconnect(){}}));
afterAll(()=>vi.unstubAllGlobals());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('OperationalEvents failure states', () => {
  it('keeps routine deliveries separate and switches the table to redelivery requests',async()=>{
    state.detail={};state.global={data:[],isPending:false,isError:false};
    const common={tenant_id:'tenant-1',severity:'low',created_at:'2026-12-11T12:00:00Z',resolved_at:null,description:'Relato QA'};
    state.filtered={data:[
      {...common,id:'delivered-qa',event_type:'delivered',report_details:{label:'ENTREGUE'},clients:{company_name:'Cliente entregue QA'}},
      {...common,id:'redelivery-qa',event_type:'outros',report_details:{label:'SOLICITAR REENTREGA',event_subtype:'solicitar_reentrega'},clients:{company_name:'Cliente reentrega QA'}},
    ],isLoading:false,isError:false,isFetching:false};
    render(<MemoryRouter><OperationalEvents/></MemoryRouter>);
    expect(screen.getByText('Cliente reentrega QA')).toBeVisible();
    expect(screen.queryByText('Cliente entregue QA')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab',{name:/^Entregues/}));
    expect(screen.getByText('Cliente entregue QA')).toBeVisible();
    expect(screen.queryByText('Cliente reentrega QA')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab',{name:/^Reentregas/}));
    expect(screen.getByText('Cliente reentrega QA')).toBeVisible();
    expect(screen.queryByText('Cliente entregue QA')).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tab',{name:/^Reentregas/}),{key:'End'});
    expect(screen.getByRole('tab',{name:/^Todas/})).toHaveAttribute('aria-selected','true');
    expect(screen.getByText('Cliente entregue QA')).toBeVisible();
  });
  it('opens the complete notified occurrence independently of table filters and hides it on read failure',async()=>{
    state.global={data:[],isPending:false,isError:false};state.filtered={data:[],isLoading:false,isError:false,isFetching:false};
    state.detail={isFetchedAfterMount:true,error:null,data:{id:'c0000000-0000-4000-8000-000000000001',tenant_id:'tenant-1',event_type:'partial_delivery',severity:'medium',created_at:'2026-12-11T12:00:00Z',resolved_at:null,
      description:'Duas unidades devolvidas por avaria',report_details:{label:'DEVOLUÇÃO PARCIAL',returned_product_rows:[{description:'Produto QA',quantity_returned:2,unit:'UN'}]},fiscal_documents:{invoice_number:'636421'}}};
    const view=render(<MemoryRouter initialEntries={['/events?event=c0000000-0000-4000-8000-000000000001']}><OperationalEvents/></MemoryRouter>);
    expect(await screen.findByRole('heading',{name:'DEVOLUÇÃO PARCIAL'})).toBeInTheDocument();
    expect((screen.getByRole('textbox',{name:'Texto da ocorrência para cliente'}) as HTMLTextAreaElement).value).toContain('NF: 636421');
    expect((screen.getByRole('textbox',{name:'Texto da ocorrência para cliente'}) as HTMLTextAreaElement).value).toContain('Produto QA — quantidade informada: 2 UN');
    state.detail={...state.detail,error:new Error('Sessão expirada')};view.rerender(<MemoryRouter><OperationalEvents/></MemoryRouter>);
    await waitFor(()=>expect(screen.queryByRole('heading',{name:'DEVOLUÇÃO PARCIAL'})).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível abrir esta ocorrência');state.detail={};
  });
  it('never turns failed total and filtered reads into zero counts or empty reports', () => {
    state.global = {
      data: undefined,
      error: new Error('falha geral QA'),
      isPending: false,
      isError: true,
      refetch: vi.fn(),
    };
    state.filtered = {
      data: undefined,
      error: new Error('falha filtrada QA'),
      isLoading: false,
      isError: true,
      isFetching: false,
      refetch: vi.fn(),
    };

    render(<MemoryRouter><OperationalEvents /></MemoryRouter>);

    expect(screen.getByText('indisponível')).toBeInTheDocument();
    expect(screen.getByText(/Totais indisponíveis/)).toBeInTheDocument();
    expect(screen.getAllByText('—').filter(node=>!node.closest('[role="tablist"]'))).toHaveLength(4);
    expect(within(screen.getByRole('tablist',{name:'Tipos de ocorrência'})).getAllByText('—')).toHaveLength(9);
    expect(screen.getByText('falha geral QA')).toBeInTheDocument();
    expect(screen.getByText('falha filtrada QA')).toBeInTheDocument();
    expect(screen.getByText('Responsabilidade indisponível enquanto a consulta não puder ser confirmada.')).toBeInTheDocument();
    expect(screen.getByText('Ocorrências por motorista indisponíveis enquanto a consulta não puder ser confirmada.')).toBeInTheDocument();
    expect(screen.queryByText('Sem dados nos últimos 12 meses')).not.toBeInTheDocument();
    expect(screen.queryByText('Sem ocorrências no período')).not.toBeInTheDocument();
    expect(screen.queryByText('Nenhuma ocorrência registrada')).not.toBeInTheDocument();
  });
});

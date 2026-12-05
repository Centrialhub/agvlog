import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {DriverOccurrenceInbox} from '@/components/operational-events/DriverOccurrenceInbox';
const state=vi.hoisted(()=>({role:'operator',fetched:true,error:null as Error|null,write:vi.fn(),toast:vi.fn(),rows:[] as unknown[]}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'actor'}})}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'tenant'},currentRole:state.role,loading:false,switchingTenant:false})}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:state.toast})}));
vi.mock('@/hooks/useOperationalEvents',()=>({useOperationalEventsFiltered:()=>({data:state.rows,isFetchedAfterMount:state.fetched,error:state.error,refetch:vi.fn()}),EVENT_TYPE_LABELS:{missing_goods:'Falta de mercadoria'},SEVERITY_LABELS:{}}));
vi.mock('@/components/driver/DriverConversation',()=>({DriverConversation:()=>null,EventConversation:()=>null}));
const row=(id:string,type='missing_goods',source='driver_app')=>({id,event_type:type,payload:{source},description:'FALTA DE MERCADORIA\nNF: 999001\nProduto QA: 2 unidades',report_details:null,created_at:'2026-12-05T12:00:00Z',resolved_at:null,resolution:null,loads:{load_number:'999001'},drivers:{name:'Motorista QA'},clients:{company_name:'Cliente QA'}});
beforeEach(()=>{vi.clearAllMocks();Object.assign(state,{role:'operator',fetched:true,error:null,rows:[row('one'),row('two','delivered'),row('three','other','operator')]});state.write.mockResolvedValue(undefined);Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:state.write}});});
afterEach(cleanup);
it('shows pending driver reports in the shortages/report inbox and copies the complete description',async()=>{
 render(<MemoryRouter><DriverOccurrenceInbox shortagesOnly/></MemoryRouter>);
 expect(screen.getByText(/1 relato\(s\) em análise/)).toBeVisible();
 fireEvent.click(screen.getByText(/Falta de mercadoria · Motorista QA/));fireEvent.click(screen.getByRole('button',{name:'Copiar texto'}));
 await waitFor(()=>expect(state.write).toHaveBeenCalledTimes(1));expect(state.write.mock.calls[0][0]).toContain('Produto QA: 2 unidades');
 expect(screen.getByRole('link',{name:'Abrir todas as ocorrências'})).toHaveAttribute('href','/events');
});
it('does not show cached reports after a failed or unvalidated refresh',()=>{
 const view=render(<MemoryRouter><DriverOccurrenceInbox/></MemoryRouter>);state.error=new Error('Offline');view.rerender(<MemoryRouter><DriverOccurrenceInbox/></MemoryRouter>);
 expect(screen.queryByText(/Falta de mercadoria · Motorista QA/)).not.toBeInTheDocument();expect(screen.getByRole('alert')).toBeVisible();
 state.error=null;state.fetched=false;view.rerender(<MemoryRouter><DriverOccurrenceInbox/></MemoryRouter>);expect(screen.getByRole('status')).toBeVisible();
});
it('does not expose the operational inbox to client roles',()=>{
 state.role='client';render(<MemoryRouter><DriverOccurrenceInbox/></MemoryRouter>);expect(screen.queryByText(/Relatos recebidos/)).not.toBeInTheDocument();
});

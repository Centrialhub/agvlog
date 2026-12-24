import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import Traceability from '@/pages/Traceability';

const m=vi.hoisted(()=>({ranges:[] as number[][],filters:[] as Array<[string,string,unknown]>,blob:null as Blob|null,copy:vi.fn(),fail:false}));
const tenant='10000000-0000-4000-8000-000000000001',clientId='20000000-0000-4000-8000-000000000001',loadId='30000000-0000-4000-8000-000000000001',cteId='40000000-0000-4000-8000-000000000001';
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'10000000-0000-4000-8000-000000000001'}})}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:vi.fn()})}));
vi.mock('@/hooks/useOperationalEvents',()=>({useCreateOperationalEvent:()=>({isPending:false,mutateAsync:vi.fn()})}));
const documents=Array.from({length:1205},(_,index)=>({id:`note-${index}`,invoice_number:String(700000+index),issue_date:'2026-07-15',
  created_at:index===1204?'2026-07-16T12:00:00Z':'2026-12-24T12:00:00Z',document_type:'inbound',status:'confirmed',deleted_at:null,load_id:index===1000?loadId:null,
  client_id:clientId,recipient:index===1000?'Cliente especial':'Cliente QA',recipient_cnpj:'00123456000100',remitter:'Fornecedor QA',remitter_cnpj:'00987654000100',
  cte_emitted_outbound_id:index===1000?cteId:null,loads:index===1000?{id:loadId,load_number:'20261043',status:'planned'}:null,
  clients:index===1000?{company_name:'Cliente especial',tax_id:'11222333000199'}:null}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
  let from=0,to=50,cte=false;const bounds:Array<[string,string,unknown]>=[];
  const q={select:(columns:string)=>{cte=columns==='id,invoice_number';return q;},eq:(key:string,value:unknown)=>{m.filters.push(['eq',key,value]);return q;},order:()=>q,in:()=>q,
    gte:(key:string,value:string)=>{bounds.push(['gte',key,value]);m.filters.push(['gte',key,value]);return q;},
    lte:(key:string,value:string)=>{bounds.push(['lte',key,value]);m.filters.push(['lte',key,value]);return q;},
    lt:(key:string,value:string)=>{bounds.push(['lt',key,value]);return q;},ilike:()=>q,
    range:(a:number,b:number)=>{from=a;to=b;if(table==='fiscal_documents'&&!cte)m.ranges.push([a,b]);return q;},
    abortSignal:async()=>{
      if(table!=='fiscal_documents')return {data:[],error:null};
      if(cte)return {data:[{id:cteId,invoice_number:'9999'}],error:null};
      if(m.fail&&from>=200)return {data:null,error:new Error('Falha no lote seguinte')};
      const filtered=documents.filter(doc=>bounds.every(([op,key,value])=>{const actual=String(doc[key as keyof typeof doc]||'');return op==='gte'?actual>=String(value):op==='lte'?actual<=String(value):actual<String(value);}));
      return {data:filtered.slice(from,to+1),error:null};
    }};return q;
}}}));
let client:QueryClient;
beforeEach(()=>{m.ranges=[];m.filters=[];m.blob=null;m.fail=false;vi.clearAllMocks();
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:m.copy.mockResolvedValue(undefined)}});
  vi.spyOn(URL,'createObjectURL').mockImplementation(blob=>{m.blob=blob as Blob;return 'blob:report';});
  vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  client=new QueryClient({defaultOptions:{queries:{retry:false}}});
});
afterEach(()=>{cleanup();client.clear();vi.restoreAllMocks();});
function show(){render(<MemoryRouter><QueryClientProvider client={client}><Traceability/></QueryClientProvider></MemoryRouter>);}
async function july(){fireEvent.change(screen.getByLabelText('Mês de emissão'),{target:{value:'2026-07'}});await screen.findByText('Página 1 de 25 · 1205 notas no total · 50 nesta página');}

it('finds all July notes, exports all 1,205 rows and keeps 50 per visual page',async()=>{
  show();await screen.findByText('700000');await july();
  expect(screen.getByLabelText('Emissão de')).toHaveValue('2026-07-01');expect(screen.getByLabelText('Emissão até')).toHaveValue('2026-07-31');
  expect(screen.getByLabelText('Importada de')).toHaveValue('');
  expect(m.ranges).toContainEqual([1200,1399]);
  expect(m.filters).toContainEqual(['eq','tenant_id',tenant]);
  fireEvent.click(screen.getByRole('button',{name:'Próxima'}));await screen.findByText('700050');
  expect(screen.queryByText('700000')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Exportar todos CSV'}));
  const csv=await new Promise<string>(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.readAsText(m.blob!);});
  expect(csv.trim().split('\r\n')).toHaveLength(1206);expect(csv).toContain('701204');
  expect(csv).toContain('CNPJ Cliente');expect(csv).toContain('CNPJ Fornecedor');
  const lines=csv.trim().split('\r\n'),headers=lines[0].split(';'),entry=lines.find(line=>line.startsWith('701000;'))!.split(';');
  expect(entry).toHaveLength(headers.length);
  expect(entry[headers.indexOf('CNPJ Cliente')]).toBe('00123456000100');
  expect(entry[headers.indexOf('CNPJ Fornecedor')]).toBe('00987654000100');
  expect(entry[headers.indexOf('CT-e emitido')]).toBe('9999');
});

it('filters a client beyond the first page and exposes working copy, client, load and CT-e actions',async()=>{
  show();await screen.findByText('700000');await july();
  const input=screen.getByLabelText('Cliente');
  fireEvent.change(input,{target:{value:'Cliente especial'}});
  const link=await screen.findByRole('link',{name:'Cliente especial'});const row=link.closest('tr')!;
  expect(link).toHaveAttribute('href',`/clients?clientId=${clientId}`);
  expect(within(row).getByRole('link',{name:'20261043'})).toHaveAttribute('href',`/loads/${loadId}`);
  expect(within(row).getByRole('link',{name:'9999'})).toHaveAttribute('href',`/cte-monitor?fiscalDocumentId=${cteId}`);
  fireEvent.click(screen.getByRole('checkbox',{name:/Mostrar dados complementares/}));
  fireEvent.click(within(row).getByRole('button',{name:'Copiar CNPJ do cliente'}));
  await waitFor(()=>expect(m.copy).toHaveBeenCalledWith('00123456000100'));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByText('Página 1 de 1 · 1 notas no total · 1 nesta página')).toBeInTheDocument();
});

it('never offers a complete CSV when a later query batch fails',async()=>{
  show();await screen.findByText('700000');m.fail=true;
  fireEvent.change(screen.getByLabelText('Mês de emissão'),{target:{value:'2026-07'}});
  await screen.findByText('Falha no lote seguinte');
  expect(screen.queryByRole('button',{name:'Exportar todos CSV'})).not.toBeInTheDocument();expect(m.blob).toBeNull();
});

it('preserves explicitly chosen import dates when combining them with an issue month',async()=>{
  show();await screen.findByText('700000');
  fireEvent.change(screen.getByLabelText('Importada de'),{target:{value:'2026-12-01'}});
  fireEvent.change(screen.getByLabelText('Mês de emissão'),{target:{value:'2026-07'}});
  await screen.findByText('Página 1 de 25 · 1204 notas no total · 50 nesta página');
  expect(screen.getByLabelText('Importada de')).toHaveValue('2026-12-01');
});

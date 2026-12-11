import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {OccurrencePrintButton} from '@/components/operational-events/OccurrencePrintButton';
import type {OperationalEvent} from '@/hooks/useOperationalEvents';
const s=vi.hoisted(()=>({toast:vi.fn(),build:vi.fn(),replace:vi.fn(),eq:vi.fn(),error:null as unknown,role:'operator',rows:[] as unknown[]}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:'20000000-0000-4000-8000-000000000001',name:'AGV'},currentRole:s.role})}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'actor'}})}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:s.toast})}));
vi.mock('@/lib/operationalEvents/occurrencePrintPdf',()=>({buildOccurrencePrintPdf:s.build}));
vi.mock('@/integrations/supabase/client',()=>{const b={select:vi.fn(),eq:s.eq,in:vi.fn(),limit:vi.fn(),abortSignal:async()=>({data:s.rows,error:s.error})};for(const m of [b.select,b.eq,b.in,b.limit])m.mockImplementation(()=>b);return {supabase:{from:()=>b}};});
const event={id:'event',tenant_id:'20000000-0000-4000-8000-000000000001',fiscal_document_id:'20000000-0000-4000-8000-000000000002',report_details:{}} as OperationalEvent;
beforeEach(()=>{vi.clearAllMocks();s.error=null;s.rows=[];s.role='operator';s.build.mockReturnValue({autoPrint:vi.fn(),output:()=>new Blob(['pdf'])});vi.spyOn(window,'open').mockReturnValue({opener:undefined,document:{title:'',body:{textContent:''}},closed:false,location:{replace:s.replace}} as unknown as Window);vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:occurrence');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('opens immediately on click, scopes invoice reads and prepares the printable PDF',async()=>{
 render(<OccurrencePrintButton event={event} timeZone="America/Sao_Paulo"/>);fireEvent.click(screen.getByRole('button',{name:'Imprimir ocorrência'}));expect(window.open).toHaveBeenCalled();
 await waitFor(()=>expect(s.replace).toHaveBeenCalledWith('blob:occurrence'));expect(s.eq).toHaveBeenCalledWith('tenant_id',event.tenant_id);expect(s.build).toHaveBeenCalledWith(expect.objectContaining({event,company:'AGV'}));
});
it('shows a useful message for blocked popups and releases the button after read failures',async()=>{
 vi.mocked(window.open).mockReturnValueOnce(null);render(<OccurrencePrintButton event={event} timeZone="America/Sao_Paulo"/>);const button=screen.getByRole('button',{name:'Imprimir ocorrência'});fireEvent.click(button);expect(s.toast).toHaveBeenCalledWith(expect.objectContaining({title:'Permita abrir a prévia'}));
 s.error=new Error('Falha de conexão');fireEvent.click(button);await waitFor(()=>expect(button).toBeEnabled());expect(s.replace).not.toHaveBeenCalled();expect(s.build).not.toHaveBeenCalled();
});
it('does not print a response from a different company or expose printing to a driver',async()=>{
 s.rows=[{id:event.fiscal_document_id,tenant_id:'20000000-0000-4000-8000-000000000009',invoice_number:'123',remitter:null,recipient:null,issue_date:null}];const v=render(<OccurrencePrintButton event={event} timeZone="America/Sao_Paulo"/>);fireEvent.click(screen.getByRole('button',{name:'Imprimir ocorrência'}));await waitFor(()=>expect(s.toast).toHaveBeenCalledWith(expect.objectContaining({title:'Falha na impressão'})));expect(s.replace).not.toHaveBeenCalled();
 s.role='driver';v.rerender(<OccurrencePrintButton event={event} timeZone="America/Sao_Paulo"/>);expect(screen.getByRole('button',{name:'Imprimir ocorrência'})).toBeDisabled();
});

import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import PortalPods from '@/pages/portal/PortalPods';
const m=vi.hoisted(()=>({download:vi.fn(),can:vi.fn(),toast:vi.fn()}));
vi.mock('@/hooks/portal/usePortalClientScope',()=>({usePortalClientScope:()=>({can:m.can})}));
vi.mock('@/hooks/portal/usePortalPods',()=>({useDownloadPortalPod:()=>({mutateAsync:m.download,isPending:false}),usePortalPods:()=>({data:[
 {id:'ready',fiscal_document_id:'doc',invoice_number:'123',proof_type:'receiver_confirmation',status:'uploaded',has_file:true},
 {id:'pending',fiscal_document_id:'doc2',invoice_number:'456',proof_type:'receiver_confirmation',status:'missing',has_file:false}],isLoading:false,refetch:vi.fn()})}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:m.toast})}));
let popup:Window;
beforeEach(()=>{vi.clearAllMocks();m.can.mockReturnValue(true);m.download.mockResolvedValue('https://fixture.invalid/signed');
 popup={opener:window,location:{replace:vi.fn()},close:vi.fn()} as unknown as Window;vi.spyOn(window,'open').mockReturnValue(popup);});
const show=()=>render(<MemoryRouter><PortalPods/></MemoryRouter>);
describe('client POD actions',()=>{
 it('offers preview and actual download for the exact receipt in desktop and mobile',async()=>{
  show();const previews=screen.getAllByRole('button',{name:'Visualizar canhoto'});expect(previews).toHaveLength(2);
  fireEvent.click(previews[0]);await waitFor(()=>expect(m.download).toHaveBeenCalledWith({id:'ready',mode:'preview'}));
  fireEvent.click(screen.getAllByRole('button',{name:'Baixar'})[1]);await waitFor(()=>expect(m.download).toHaveBeenCalledWith('ready'));
  expect(popup.location.replace).toHaveBeenCalledWith('https://fixture.invalid/signed');
  const row=screen.getByRole('row',{name:/456/});expect(within(row).queryByRole('button')).not.toBeInTheDocument();
 });
 it('hides both actions without download permission',()=>{m.can.mockReturnValue(false);show();expect(screen.queryByRole('button',{name:'Visualizar canhoto'})).not.toBeInTheDocument();expect(screen.queryByRole('button',{name:'Baixar'})).not.toBeInTheDocument();});
});

import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {RedeliveryApprovalPanel} from '@/components/operational-events/RedeliveryApprovalPanel';
const state=vi.hoisted(()=>({allowed:true,busy:false,pending:null as Record<string,unknown>|null,submit:vi.fn(),data:{} as Record<string,unknown>,toast:vi.fn()}));
vi.mock('@/hooks/useDriverRedeliveryApproval',()=>({useDriverRedeliveryApproval:()=>({...state,recoveryError:null,context:{data:state.data,isFetching:false,isPending:false,refetch:vi.fn()}})}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:state.toast})}));
afterEach(cleanup);beforeEach(()=>{
  vi.clearAllMocks();state.allowed=true;state.pending=null;state.busy=false;state.submit.mockResolvedValue({status:'approved'});
  state.data={approved:false,mode:'whole_document',can_approve:true,revision:'a'.repeat(64),invoice_number:'635002',items:[{
    id:'f2000000-0000-4000-8000-000000000001',item_description:'Produto QA',quantity:10,remaining_quantity:10,pallet_count:1,weight_kg:12,volume_m3:0.5,
  }]};
});
it('requires explicit human confirmation of an undelivered note before authorizing release',async()=>{
  render(<RedeliveryApprovalPanel eventId="event"/>);fireEvent.click(screen.getByRole('button',{name:'Autorizar reentrega'}));
  expect(screen.getByRole('button',{name:'Confirmar autorização e liberar nota'})).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar autorização e liberar nota'}));
  await waitFor(()=>expect(state.submit).toHaveBeenCalledWith(expect.objectContaining({confirmed_not_delivered:true,revision:'a'.repeat(64),
    items:[{source_item_id:'f2000000-0000-4000-8000-000000000001',item_description:'Produto QA',pallet_count:1,weight_kg:12,volume_m3:0.5}]})));
  await waitFor(()=>expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({title:'Reentrega autorizada'})));
});
it('requires physical quantities of the undelivered balance instead of silently resending delivered quantities',()=>{
  state.data={...state.data,mode:'balance',items:[{...(state.data.items as Record<string,unknown>[])[0],remaining_quantity:2}]};
  render(<RedeliveryApprovalPanel eventId="event"/>);fireEvent.click(screen.getByRole('button',{name:'Autorizar reentrega'}));
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getByRole('button',{name:'Confirmar autorização e liberar nota'})).toBeDisabled();
  expect(state.submit).not.toHaveBeenCalled();
});
it('hides authorization from non-admins and only retries the saved command after an uncertain send',async()=>{
  state.allowed=false;const view=render(<RedeliveryApprovalPanel eventId="event"/>);
  expect(screen.queryByRole('button',{name:'Autorizar reentrega'})).not.toBeInTheDocument();
  state.allowed=true;state.pending={request_id:'original'};view.rerender(<RedeliveryApprovalPanel eventId="event"/>);
  fireEvent.click(screen.getByRole('button',{name:'Recuperar autorização pendente'}));
  await waitFor(()=>expect(state.submit).toHaveBeenCalledWith(undefined));
});

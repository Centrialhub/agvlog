import {expect,it,type Mock} from 'vitest';
import {fireEvent,screen,waitFor} from '@testing-library/react';
type Context={mocks:{documents:Record<string,unknown>[];items:Record<string,unknown>[];create:Mock};openDelivery:()=>Promise<void>;fillProof:()=>Promise<void>};
export function registerDriverNoteSelectionContract({mocks,openDelivery,fillProof}:Context){
 it('requires an individual canhoto for Tudo Entregue and clears the photo when switching invoices',async()=>{
  mocks.documents=['first-note','second-note'].map(fiscal_document_id=>({fiscal_document_id,fiscal_documents:{status:'in_transit'}}));
  await openDelivery();const picker=await screen.findByLabelText('Nota fiscal desta baixa *');
  await waitFor(()=>expect((picker as HTMLSelectElement).options.length).toBe(3));
  fireEvent.change(picker,{target:{value:'first-note'}});fireEvent.change(screen.getByLabelText(/Recebedor/),{target:{value:'Recebedor QA'}});
  expect(screen.getByRole('button',{name:'Confirmar entrega'})).toBeDisabled();
  await fillProof();await waitFor(()=>expect(screen.getByRole('button',{name:'Confirmar entrega'})).toBeEnabled());
  fireEvent.change(picker,{target:{value:'second-note'}});expect(screen.getByRole('button',{name:'Confirmar entrega'})).toBeDisabled();
  await fillProof();fireEvent.click(screen.getByRole('button',{name:'Confirmar entrega'}));
  await waitFor(()=>expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({details:expect.objectContaining({target_document_id:'second-note',entry_mode:'all_delivered'})})));
 });
}

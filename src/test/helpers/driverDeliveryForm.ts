import {fireEvent,screen,waitFor} from '@testing-library/react';
export async function fillDriverDeliveryProof(){
  const target=await screen.findByLabelText('Nota fiscal desta baixa *') as HTMLSelectElement;
  await waitFor(()=>expect(target.options.length).toBeGreaterThan(1));
  if(!target.value)fireEvent.change(target,{target:{value:target.options[1].value}});
  fireEvent.change(screen.getByLabelText(/Recebedor/),{target:{value:'Recebedor QA'}});
  fireEvent.click(await screen.findByRole('button',{name:'Digitalizar canhoto teste'}));
  expect(screen.queryByRole('button',{name:'Assinar teste'})).not.toBeInTheDocument();
  expect(screen.queryByText('Capture a assinatura')).not.toBeInTheDocument();
}

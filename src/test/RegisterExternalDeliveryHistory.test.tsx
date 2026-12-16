import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';import {afterEach,expect,it,vi} from 'vitest';
import {RegisterExternalDeliveryHistory} from '@/components/loads/RegisterExternalDeliveryHistory';
const mock=vi.hoisted(()=>({submit:vi.fn(),recover:vi.fn()}));
vi.mock('@/hooks/useExternalDeliveryHistory',()=>({useExternalDeliveryHistory:()=>({pending:[],error:'',isPending:false,submit:mock.submit,recover:mock.recover})}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it('requires the explicit external-delivery declaration and sends only the selected historical notes',async()=>{
 const registered=vi.fn();mock.submit.mockResolvedValue({});render(<RegisterExternalDeliveryHistory documentIds={['nf-a','nf-b']} onClose={vi.fn()} onRegistered={registered}/>);
 const button=screen.getByRole('button',{name:/^Registrar histórico$/});expect(button).toBeDisabled();
 fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(button);
 await waitFor(()=>expect(registered).toHaveBeenCalledOnce());expect(mock.submit).toHaveBeenCalledWith('registro',expect.objectContaining({document_ids:['nf-a','nf-b'],confirmed_external_delivery:true}));
 expect(mock.submit.mock.calls[0][1]).not.toHaveProperty('vehicle_id');expect(mock.submit.mock.calls[0][1]).not.toHaveProperty('driver_id');
});


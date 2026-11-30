import {fireEvent,render,screen} from '@testing-library/react';
import {expect,it} from 'vitest';
import {useDriverDeliveryEventDraft} from '@/hooks/useDriverDeliveryEventDraft';
import {DriverDeliveryProductsField} from '@/components/driver/deliveries/DriverDeliveryProductsField';
import {getDriverDeliveryEvent,type StopProduct} from '@/components/driver/deliveries/driverDeliveryEvents';
import {ReturnedProductRows} from '@/components/driver/ReturnedProductRows';
const products:StopProduct[]=[{id:'soap',sku:'SAB',name:'Sabonete',qty:12,unit:'CX',price:0,documentStatus:null,invoiceNumber:'123'},
 {id:'deodorant',sku:'DES',name:'Desodorante',qty:3,unit:'UN',price:0,documentStatus:null,invoiceNumber:'123'}];
function Form({items=products}:{items?:StopProduct[]}){const draft=useDriverDeliveryEventDraft();return <><DriverDeliveryProductsField definition={getDriverDeliveryEvent('devolucao_parcial')!} allProducts={items} products={items} draft={draft} totalReturnedQuantity={0} totalReturnValue={0}/><output aria-label="Seleção">{JSON.stringify(draft.returnedItems)}</output></>;}
it('selects one product independently and edits only its returned quantity',()=>{
 render(<Form/>);expect(screen.getAllByRole('checkbox')).toHaveLength(2);
 fireEvent.click(screen.getByRole('checkbox',{name:/Desodorante/}));
 expect(screen.getByLabelText('Seleção')).toHaveTextContent('{"deodorant":1}');
 fireEvent.change(screen.getByLabelText('Quantidade devolvida de Desodorante'),{target:{value:'2'}});
 expect(screen.getByLabelText('Seleção')).toHaveTextContent('{"deodorant":2}');
 expect(screen.getByRole('checkbox',{name:/Sabonete/})).toHaveAttribute('aria-checked','false');
 expect(screen.queryByText(/R\$ 0/)).not.toBeInTheDocument();
});
it('does not manufacture product quantities from an old imported summary',()=>{
 render(<Form items={[{...products[0],name:'Sabonete, Desodorante',requiresDetail:true}]}/>);
 expect(screen.getByRole('alert')).toHaveTextContent('XML original');expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});
it('shows the same returned item and quantity in the shared driver and billing detail',()=>{
 render(<ReturnedProductRows details={{returned_items:{deodorant:2},returned_product_rows:[{item_id:'deodorant',description:'Desodorante',invoice_number:'123',unit:'UN',quantity_returned:2},{item_id:'soap',description:'Sabonete',unit:'CX',quantity_returned:12}]}}/>);
 expect(screen.getByText('Desodorante')).toBeInTheDocument();expect(screen.getByText('NF 123 · 2 UN devolvido(s)')).toBeInTheDocument();expect(screen.queryByText('Sabonete')).not.toBeInTheDocument();
});

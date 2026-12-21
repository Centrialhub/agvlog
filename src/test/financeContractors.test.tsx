import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {FinanceContractorsPanel} from '@/components/financial/FinanceContractorsPanel';
import {readFinanceContractors} from '@/lib/financial/contractors';
const state=vi.hoisted(()=>({wrong:false,invalid:false,commands:[] as string[]}));
const tenant='ac000000-0000-4000-8000-000000000011',actor='ac000000-0000-4000-8000-000000000012',contractor='ac000000-0000-4000-8000-000000000013';
vi.mock('@/integrations/supabase/client',()=>({supabase:{marker:true,rpc:async function(this:{marker:boolean},name:string){
 if(!this.marker)throw Error('Unbound SDK');state.commands.push(name);
 const scope={version:1,tenant_id:state.wrong?actor:tenant,actor_id:actor};
 if(name==='get_finance_contractor_directory')return{error:null,data:{...scope,rows:[{id:contractor,tenant_id:tenant,company_name:'Contratante A',tax_id:'11222333000181',active:true,is_supplier:true}]}};
 const values={nominal_cents:state.invalid?null:'200000',received_allocated_cents:state.invalid?null:'0',open_cents:state.invalid?null:'200000'};
 return{error:null,data:{...scope,from:null,to:null,unassigned_documents:0,unassigned_titles:0,rows:[{id:contractor,name:'Contratante A',tax_id:'11222333000181',document_count:200,recipient_count:200,
 portfolio:{version:1,tenant_id:tenant,client_id:contractor,from:null,to:null,as_of:'2026-12-21',total_titles:200,canceled_titles:0,invalid_titles:state.invalid?1:0,totals_valid:!state.invalid,...values,overdue_cents:state.invalid?null:'0',status_rows:[{status:'pending',count:200,...values}]}}]}};
}}}));
let client:QueryClient;
beforeEach(()=>{state.wrong=false;state.invalid=false;state.commands=[];client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});});
afterEach(()=>{cleanup();client.clear();});
it('renders one contractor for 200 recipients and selects the contractor filter, using validated server totals',async()=>{
 const select=vi.fn();render(<QueryClientProvider client={client}><FinanceContractorsPanel tenant={tenant} actor={actor} from={null} to={null} onSelect={select}/></QueryClientProvider>);
 const button=await screen.findByRole('button',{name:'Contratante A'});const row=button.closest('tr')!;
 expect(within(row).getAllByRole('cell')).toHaveLength(6);expect(screen.getAllByRole('row')).toHaveLength(2);
 expect(within(row).getAllByText('200')).toHaveLength(3);fireEvent.click(button);expect(select).toHaveBeenCalledWith(contractor);
 expect(state.commands).toEqual(['get_finance_contractor_groups']);
});
it('does not display amounts for an invalid financial position',async()=>{
 state.invalid=true;render(<QueryClientProvider client={client}><FinanceContractorsPanel tenant={tenant} actor={actor} from={null} to={null} onSelect={vi.fn()}/></QueryClientProvider>);
 expect(await screen.findAllByText('Requer conferência')).toHaveLength(2);
});
it('checks the directory scope and fails closed on a group response from another tenant',async()=>{
 expect((await readFinanceContractors(tenant,actor)).map(row=>row.id)).toEqual([contractor]);state.wrong=true;
 await expect(readFinanceContractors(tenant,actor)).rejects.toThrow('fora da empresa');
 render(<QueryClientProvider client={client}><FinanceContractorsPanel tenant={tenant} actor={actor} from={null} to={null} onSelect={vi.fn()}/></QueryClientProvider>);
 expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível conferir os contratantes');expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

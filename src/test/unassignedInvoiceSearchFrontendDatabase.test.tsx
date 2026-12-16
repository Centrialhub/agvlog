import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import type {PGlite} from '@electric-sql/pglite';
import {beforeAll,beforeEach,afterEach,afterAll,expect,it,vi} from 'vitest';
import {UnassignedInvoiceSearch} from '@/components/loads/UnassignedInvoiceSearch';
import {DocumentChangeRecoveryPanel} from '@/components/loads/DocumentChangeRecoveryPanel';
import {createDocumentChangeDatabase,documentChangeIds as i,seedDocumentChanges} from './helpers/documentChangesDatabase';
import {twoPlannedTrips} from './helpers/replanningDatabase';
import {compositionRpc} from './helpers/compositionDatabase';
vi.hoisted(async()=>{const {Blob,File}=await import('node:buffer');vi.stubGlobal('Blob',Blob);vi.stubGlobal('File',File);});
vi.mock('@/components/ui/select',async()=>{
 const React=await import('react');
 type P={id?:string;value?:string;children?:import('react').ReactNode};
 const SelectTrigger=()=>null,SelectContent=()=>null,SelectItem=()=>null,SelectValue=()=>null;
 const text=(node:import('react').ReactNode):string=>React.Children.toArray(node).map(c=>typeof c==='string'||typeof c==='number'?String(c):React.isValidElement<P>(c)?text(c.props.children):'').join(' ');
 const Select=({children,value,onValueChange,disabled}:{children?:import('react').ReactNode;value?:string;onValueChange?:(v:string)=>void;disabled?:boolean})=>{
  let id:string|undefined;const options:Array<{value:string;label:string}>=[];
  const walk=(node:import('react').ReactNode)=>React.Children.forEach(node,c=>{if(!React.isValidElement<P>(c))return;if(c.type===SelectTrigger)id=c.props.id;if(c.type===SelectItem&&c.props.value)options.push({value:c.props.value,label:text(c.props.children)});else walk(c.props.children);});walk(children);
  return <select id={id} value={value} disabled={disabled} onChange={e=>onValueChange?.(e.target.value)}><option value="">Selecione</option>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>;
 };
 return {Select,SelectTrigger,SelectContent,SelectItem,SelectValue};
});
const mock=vi.hoisted(()=>({rpc:vi.fn(),read:vi.fn(),success:vi.fn(),error:vi.fn(),busy:vi.fn(),loseReply:false,linkedReply:false,foreignReply:false}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:i.tenant}})}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:i.operator}})}));
vi.mock('@/hooks/useSonnerToast',()=>({useSonnerToast:()=>({success:mock.success,error:mock.error})}));
vi.mock('@/components/maps/LocationPicker',()=>({LocationPicker:()=>null}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc,from:()=>{
 const filters:Record<string,unknown>={};let first=0,last=19;
 const read=async()=>{mock.read({...filters,first,last});
  const rows:Record<string,unknown>[]=(await db.query<Record<string,unknown>>('select * from fiscal_documents where tenant_id=$1 and invoice_number=$2 and load_id is null and deleted_at is null and external_history_group_id is null and document_type=$3 order by id',[filters.tenant_id,filters.invoice_number,filters.document_type])).rows.map(row=>({remitter:null,remitter_cnpj:null,recipient:null,recipient_city:null,recipient_state:null,...row}));
  return {data:rows.slice(first,last+1).map(row=>({...row,load_id:mock.linkedReply?i.load:null,tenant_id:mock.foreignReply?i.otherTenant:row.tenant_id})),count:rows.length,error:null};
 };
 const query={select:()=>query,eq:(k:string,v:unknown)=>{filters[k]=v;return query;},is:(k:string,v:unknown)=>{filters[k]=v;return query;},order:()=>query,
 range:(a:number,b:number)=>{first=a;last=b;return query;},abortSignal:read,then:(resolve:(v:unknown)=>void,reject:(e:unknown)=>void)=>read().then(resolve,reject)};return query;
}}}));
let db:PGlite;let client:QueryClient;let trips:Awaited<ReturnType<typeof twoPlannedTrips>>;
beforeAll(async()=>{db=await createDocumentChangeDatabase();await db.exec('alter table fiscal_documents add column external_history_group_id uuid');},30000);afterAll(async()=>{await db?.close();vi.unstubAllGlobals();});
beforeEach(async()=>{
 vi.clearAllMocks();mock.loseReply=false;mock.linkedReply=false;mock.foreignReply=false;localStorage.clear();await seedDocumentChanges(db);trips=await twoPlannedTrips(db);
 client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
 Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(_key:string,work:()=>Promise<unknown>)=>work()}});
 mock.rpc.mockImplementation((name:string,args:Record<string,unknown>)=>({abortSignal:async()=>{
  try{const rows=name==='get_load_document_change_context'
   ?(await compositionRpc(db,'select get_load_document_change_context($1,$2,$3) result',[args._tenant_id,args._load_id,args._document_ids])).rows
   :(await compositionRpc(db,'select change_load_documents($1::jsonb) result',[JSON.stringify(args._payload)])).rows;
   if(name==='change_load_documents_v2'&&mock.loseReply){mock.loseReply=false;return {data:{},error:null};}
   return {data:(rows[0] as {result:unknown}).result,error:null};
  }catch(error){return {data:null,error};}
 }}));
});
afterEach(()=>{cleanup();client.clear();});
const show=(target=i.load2)=>render(<QueryClientProvider client={client}><DocumentChangeRecoveryPanel/><UnassignedInvoiceSearch targetLoadId={target} targetLoadNumber={target?'1002':undefined} disabled={false} onBusyChange={mock.busy}/></QueryClientProvider>);
async function search(number='333'){
 fireEvent.change(screen.getByLabelText('Buscar nota fiscal sem carga pelo número da NF'),{target:{value:number}});fireEvent.click(screen.getByRole('button',{name:'Pesquisar NF'}));
 await screen.findByText(new RegExp(`nota\\(s\\) sem carga para a NF ${number}`));
}
async function confirm(){fireEvent.click(screen.getByRole('button',{name:'Incluir na carga 1002'}));const dialog=await screen.findByRole('dialog');
 const select=await within(dialog).findByLabelText('Destino dos documentos');await waitFor(()=>expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
 fireEvent.change(select,{target:{value:trips.targetStop}});fireEvent.change(within(dialog).getByLabelText('Motivo da alteração'),{target:{value:'Inclusão solicitada pelo galpão'}});
 fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar alteração'}));return dialog;
}
it('does not scan every note on entry; queries the exact NF with tenant, null load, null deletion and bounded page',async()=>{
 show();expect(mock.read).not.toHaveBeenCalled();await search();expect(mock.read).toHaveBeenLastCalledWith({tenant_id:i.tenant,invoice_number:'333',document_type:'inbound',load_id:null,deleted_at:null,external_history_group_id:null,first:0,last:19});
 expect(screen.getByText('NF 333 · Sem carga')).toBeVisible();
});
it('adds the searched NF directly to the chosen target through native audited SQL and removes it from results',async()=>{
 show();await search();await confirm();await screen.findByText('Nota incluída na carga 1002. Itens e totais atualizados.');
 expect((await db.query('select load_id from fiscal_documents where id=$1',[i.doc3])).rows[0]).toEqual({load_id:i.load2});
 expect((await db.query('select dispatch_stop_id from dispatch_stop_documents where fiscal_document_id=$1',[i.doc3])).rows[0]).toEqual({dispatch_stop_id:trips.targetStop});
 await screen.findByText('Nenhuma nota sem carga encontrada com esse número. Notas já vinculadas a uma carga não aparecem nesta pesquisa.');expect(localStorage.length).toBe(0);
});
it('does not offer notes that already have a load and does not write on a search',async()=>{
 await db.query("update fiscal_documents set invoice_number='333' where id=$1",[i.doc]);show();await search();expect(screen.getAllByText('NF 333 · Sem carga')).toHaveLength(1);
 expect(mock.rpc).not.toHaveBeenCalled();
});
it('requires a destination and disables a stale result when the operator changes the typed NF',async()=>{
 const view=show('');await search();expect(screen.getByRole('button',{name:'Incluir na carga de destino'})).toBeDisabled();view.unmount();show();await search();
 fireEvent.change(screen.getByLabelText('Buscar nota fiscal sem carga pelo número da NF'),{target:{value:'999'}});expect(screen.getByRole('button',{name:'Incluir na carga 1002'})).toBeDisabled();expect(mock.rpc).not.toHaveBeenCalled();
});
it('recovers the same uncertain inclusion without duplicating notes, products or audit history',async()=>{
 mock.loseReply=true;const view=show();await search();await confirm();await screen.findByRole('button',{name:'Recuperar alteração'});expect(mock.success).not.toHaveBeenCalled();
 const original=mock.rpc.mock.calls.find(([name])=>name==='change_load_documents_v2')![1];view.unmount();show();fireEvent.click(await screen.findByRole('button',{name:'Recuperar alteração'}));
 await screen.findByText('1 nota(s): alteração confirmada.');const calls=mock.rpc.mock.calls.filter(([name])=>name==='change_load_documents_v2');expect(calls[1][1]).toEqual(original);
 expect((await db.query('select count(*)::int n from load_items where fiscal_document_id=$1',[i.doc3])).rows[0]).toEqual({n:1});expect(localStorage.length).toBe(0);
});
it.each(['foreign','linked'])('fails closed on an incompatible %s search response',async(kind)=>{
 mock.foreignReply=kind==='foreign';mock.linkedReply=kind==='linked';show();fireEvent.change(screen.getByLabelText('Buscar nota fiscal sem carga pelo número da NF'),{target:{value:'333'}});fireEvent.click(screen.getByRole('button',{name:'Pesquisar NF'}));
 await screen.findByRole('alert');expect(screen.queryByText('NF 333 · Sem carga')).toBeNull();expect(mock.rpc).not.toHaveBeenCalled();
});

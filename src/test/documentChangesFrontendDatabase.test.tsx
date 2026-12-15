import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
import type {PGlite} from '@electric-sql/pglite';
import {afterAll,afterEach,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import LoadItemsPanel from '@/components/loads/LoadItemsPanel';
import type {ResolvedLocation} from '@/lib/geocoding';
vi.mock('@/components/maps/LocationPicker',()=>({LocationPicker:({address,onChange}:{address:string;onChange:(point:ResolvedLocation)=>void})=><button onClick={()=>onChange({latitude:-16,longitude:-44,source:'map_selected',address,provider:null,accuracy_m:null,confidence:null,audit:{selection:'synthetic_manual_point'}})}>Confirmar ponto sintético</button>}));
import {DocumentChangeRecoveryPanel} from '@/components/loads/DocumentChangeRecoveryPanel';
import {createDocumentChangeDatabase,documentChangeIds as i,seedDocumentChanges} from './helpers/documentChangesDatabase';
import {twoPlannedTrips} from './helpers/replanningDatabase';
import {compositionRpc} from './helpers/compositionDatabase';
vi.mock('@/components/ui/select',async()=>{
 const React=await import('react');
 type ChildProps={id?:string;value?:string;disabled?:boolean;'aria-label'?:string;children?:import('react').ReactNode};
 const SelectTrigger=()=>null;
 const SelectContent=()=>null;
 const SelectItem=()=>null;
 const SelectValue=()=>null;
 const Select=({children,value,onValueChange,disabled}:{children?:import('react').ReactNode;value?:string;
  onValueChange?:(value:string)=>void;disabled?:boolean})=>{
  let id:string|undefined;let ariaLabel:string|undefined;const options:Array<{value:string;disabled?:boolean;text:string}>=[];
  const textOf=(node:import('react').ReactNode):string=>React.Children.toArray(node).map(child=>
   typeof child==='string'||typeof child==='number'?String(child):
    React.isValidElement<ChildProps>(child)?textOf(child.props.children):'').join(' ').replace(/\s+/g,' ')
   .replace(/\s+([:;,.])/g,'$1').trim();
  const visit=(node:import('react').ReactNode):void=>React.Children.forEach(node,child=>{
   if(!React.isValidElement<ChildProps>(child))return;
   if(child.type===SelectTrigger){id=child.props.id;ariaLabel=child.props['aria-label'];}
   else if(child.type===SelectItem&&child.props.value)options.push({value:child.props.value,
    disabled:child.props.disabled,text:textOf(child.props.children)});
   else visit(child.props.children);
  });
  visit(children);
  return React.createElement('select',{id,'aria-label':ariaLabel,role:'combobox',value,disabled,
   onChange:(event:import('react').ChangeEvent<HTMLSelectElement>)=>onValueChange?.(event.currentTarget.value)},
  React.createElement('option',{value:'',disabled:true},''),
  ...options.map(option=>React.createElement('option',{key:option.value,value:option.value,disabled:option.disabled},option.text)));
 };
 return {Select,SelectTrigger,SelectContent,SelectItem,SelectValue,SelectGroup:SelectContent,
  SelectLabel:SelectContent,SelectSeparator:()=>null,SelectScrollUpButton:()=>null,SelectScrollDownButton:()=>null};
});
vi.hoisted(async()=>{const {Blob,File}=await import('node:buffer');vi.stubGlobal('Blob',Blob);vi.stubGlobal('File',File);});
const mock=vi.hoisted(()=>({rpc:vi.fn(),toast:vi.fn(),write:vi.fn(),savePreference:vi.fn(),loseReply:false}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:i.tenant}})}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:i.operator}})}));
vi.mock('@/hooks/useSonnerToast',()=>({useSonnerToast:()=>({success:mock.toast,error:mock.toast})}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:mock.toast})}));
vi.mock('@/hooks/useOrders',()=>({useOrders:()=>({data:[]})}));
vi.mock('@/hooks/useUserUiPreference',()=>({useUserUiPreference:(_key:string,value:unknown)=>({preference:value,isLoaded:true,savePreference:mock.savePreference})}));
vi.mock('@/hooks/useLoadItems',async importOriginal=>{
 const original=await importOriginal<typeof import('@/hooks/useLoadItems')>();return {...original,
  useLoadItems:(load:string)=>useQuery({queryKey:['load_items',load],queryFn:async()=> (await db.query('select * from load_items where load_id=$1 order by id',[load])).rows}),
  useCreateLoadItem:()=>({mutateAsync:mock.write,isPending:false}),useDeleteLoadItem:()=>({mutateAsync:mock.write,isPending:false}),useUpdateLoadItem:()=>({mutateAsync:mock.write,isPending:false})};
});
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc,from:(table:string)=>{
 const query={select:()=>query,eq:()=>query,is:()=>query,order:()=>query,limit:async()=>{
  if(table!=='fiscal_documents')throw Error('Unexpected read');return {data:(await db.query('select * from fiscal_documents order by id')).rows,error:null};
 },update:mock.write,delete:mock.write};return query;
}}}));
let db:PGlite;let client:QueryClient;let trips:Awaited<ReturnType<typeof twoPlannedTrips>>;
beforeAll(async()=>{db=await createDocumentChangeDatabase();},30000);
afterAll(async()=>{await db?.close();vi.unstubAllGlobals();});
beforeEach(async()=>{
 vi.clearAllMocks();localStorage.clear();sessionStorage.clear();mock.loseReply=false;await seedDocumentChanges(db);trips=await twoPlannedTrips(db);
 await db.query("update load_items set item_description=case when id=$1 then 'Nota original' else 'Outra nota' end",[i.item]);
 client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
 Object.defineProperty(Element.prototype,'scrollIntoView',{configurable:true,value:vi.fn()});Object.defineProperty(Element.prototype,'scrollTo',{configurable:true,value:vi.fn()});
 Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(_key:string,work:()=>Promise<unknown>)=>work()}});
 mock.rpc.mockImplementation((name:string,args:Record<string,unknown>)=>({abortSignal:async()=>{
  try{let rows:unknown[];
   if(name==='get_load_document_change_context')rows=(await compositionRpc(db,'select get_load_document_change_context($1,$2,$3) result',[args._tenant_id,args._load_id,args._document_ids])).rows;
   else if(name==='change_load_documents_v2')rows=(await compositionRpc(db,'select change_load_documents($1::jsonb) result',[JSON.stringify(args._payload)])).rows;
   else throw Error('Unexpected RPC '+name);
   if(name==='change_load_documents_v2'&&mock.loseReply){mock.loseReply=false;return {data:{},error:null};}
   return {data:(rows[0] as {result:unknown}).result,error:null};
  }catch(error){return {data:null,error};}
 }}));
});
afterEach(()=>{cleanup();client.clear();});
const show=(panel=true)=>render(<QueryClientProvider client={client}><DocumentChangeRecoveryPanel/>{panel?<LoadItemsPanel loadId={i.load}/>:null}</QueryClientProvider>);
const writes=()=>mock.rpc.mock.calls.filter(([name])=>name==='change_load_documents_v2');
async function attachDialog(){
 fireEvent.click(screen.getByRole('button',{name:'Adicionar Item'}));
 fireEvent.click(await screen.findByRole('button',{name:/NF 333/}));fireEvent.click(screen.getByRole('button',{name:'Puxar NF(s)'}));
 const dialog=await screen.findByRole('dialog');await within(dialog).findByLabelText('Motivo da alteração');return dialog;
}
async function choose(dialog:HTMLElement,name:RegExp){const select=within(dialog).getByLabelText('Destino dos documentos');
 const option=within(select).getByRole('option',{name}) as HTMLOptionElement;fireEvent.change(select,{target:{value:option.value}});
 fireEvent.change(within(dialog).getByLabelText('Motivo da alteração'),{target:{value:'Ajuste confirmado QA'}});}
describe('real invoice panel and SQL candidate, not HTTP/Auth E2E',()=>{
 it('requires an explicit stop and adds the selected note to that exact stop',async()=>{
  show();const dialog=await attachDialog();fireEvent.change(within(dialog).getByLabelText('Motivo da alteração'),{target:{value:'Adicionar nota'}});
  fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar alteração'}));expect(await within(dialog).findByRole('alert')).toHaveTextContent('explicitamente');expect(writes()).toHaveLength(0);
  await choose(dialog,/^Parada 1: Cliente QA$/);fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar alteração'}));
  await waitFor(()=>expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({title:'1 NF(s) incluída(s) com confirmação'})));
  expect((await db.query('select dispatch_stop_id from dispatch_stop_documents where fiscal_document_id=$1',[i.doc3])).rows[0]).toEqual({dispatch_stop_id:trips.sourceStop});
  expect(mock.write).not.toHaveBeenCalled();
 });
 it('recovers last-note removal after response loss and remount, without the old load panel',async()=>{
  mock.loseReply=true;const view=show();fireEvent.click(await screen.findByRole('button',{name:'Remover Nota original'}));
  const dialog=await screen.findByRole('dialog');await within(dialog).findByLabelText('Motivo da alteração');
  fireEvent.change(within(dialog).getByLabelText('Motivo da alteração'),{target:{value:'Retirar nota'}});fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar alteração'}));
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());await screen.findByRole('button',{name:'Recuperar alteração'});
  expect(mock.toast).not.toHaveBeenCalledWith(expect.objectContaining({title:expect.stringContaining('com confirmação')}));
  const original=writes()[0][1];expect((await db.query('select count(*)::int n from loads where id=$1',[i.load])).rows[0]).toEqual({n:0});
  view.unmount();show(false);fireEvent.click(await screen.findByRole('button',{name:'Recuperar alteração'}));
  await screen.findByText('1 nota(s): alteração confirmada; carga vazia removida.');expect(writes()[1][1]).toEqual(original);expect(localStorage.length).toBe(0);
  expect((await db.query("select count(*)::int n from entity_audit_log where source='document_composition'")).rows[0]).toEqual({n:1});
 });
 it('does not offer another load’s note as an automatic reassignment',async()=>{
  show();fireEvent.click(screen.getByRole('button',{name:'Adicionar Item'}));
  const other=await screen.findByRole('button',{name:/Use realocação/});expect(other).toBeDisabled();expect(writes()).toHaveLength(0);
 });
 it('leaves a stale selection rejected with no successful toast or partial attachment',async()=>{
  show();const dialog=await attachDialog();await choose(dialog,/^Parada 1: Cliente QA$/);
  await db.query("update fiscal_documents set product_summary='Outro operador' where id=$1",[i.doc3]);fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar alteração'}));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('tentativa foi desfeita');expect(localStorage.length).toBe(0);
  expect((await db.query('select load_id from fiscal_documents where id=$1',[i.doc3])).rows[0]).toEqual({load_id:null});
 });
});

it('includes a note at a new stop using an explicitly selected existing address',async()=>{
 show();const dialog=await attachDialog();await choose(dialog,/^Nova parada no mesmo endere/);
 fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar alteração'}));
 await waitFor(()=>expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({title:'1 NF(s) incluída(s) com confirmação'})));
 const row=(await db.query<{dispatch_stop_id:string}>('select dispatch_stop_id from dispatch_stop_documents where fiscal_document_id=$1',[i.doc3])).rows[0];
 expect(row.dispatch_stop_id).not.toBe(trips.sourceStop);
 const original=(await db.query('select latitude,longitude from dispatch_stops where id=$1',[trips.sourceStop])).rows[0];
 expect((await db.query('select latitude,longitude from dispatch_stops where id=$1',[row.dispatch_stop_id])).rows[0]).toEqual(original);
 expect(mock.write).not.toHaveBeenCalled();
});

it('offers a missing-point address, requires explicit location and includes the NF at a distinct stop',async()=>{
 await db.query('update dispatch_stops set latitude=null,longitude=null where id=$1',[trips.sourceStop]);
 show();const dialog=await attachDialog();await choose(dialog,/^Nova parada nesse endere/);
 expect(within(dialog).getByLabelText('Destino da nova parada')).toHaveValue('Cliente QA');
 fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar alteração'}));
 expect(await within(dialog).findByRole('alert')).toHaveTextContent('confirme o ponto');expect(writes()).toHaveLength(0);
 fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar ponto sintético'}));
 fireEvent.click(within(dialog).getByRole('button',{name:'Confirmar alteração'}));
 await waitFor(()=>expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({title:'1 NF(s) incluída(s) com confirmação'})));
 const row=(await db.query<{dispatch_stop_id:string}>('select dispatch_stop_id from dispatch_stop_documents where fiscal_document_id=$1',[i.doc3])).rows[0];
 expect(row.dispatch_stop_id).not.toBe(trips.sourceStop);
 expect((await db.query('select latitude::float,longitude::float from dispatch_stops where id=$1',[row.dispatch_stop_id])).rows[0]).toEqual({latitude:-16,longitude:-44});
 expect((await db.query('select latitude,longitude from dispatch_stops where id=$1',[trips.sourceStop])).rows[0]).toEqual({latitude:null,longitude:null});
});

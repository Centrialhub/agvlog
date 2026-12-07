import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterAll,afterEach,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {LoadRemovalAction} from '@/components/loads/LoadRemovalAction';
import type {Load} from '@/hooks/useLoads';
import {createLoadReleaseDatabase} from './helpers/loadReleaseDatabase';
import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';
import {changeDocuments,documentChangePayload} from './helpers/documentChangesDatabase';
vi.hoisted(async()=>{const {Blob,File}=await import('node:buffer');vi.stubGlobal('Blob',Blob);vi.stubGlobal('File',File);});
const mock=vi.hoisted(()=>({rpc:vi.fn(),success:vi.fn(),navigate:vi.fn()}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:i.tenant}})}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:i.operator}})}));
vi.mock('@/hooks/useSonnerToast',()=>({useSonnerToast:()=>({success:mock.success})}));
vi.mock('react-router-dom',()=>({useNavigate:()=>mock.navigate}));
vi.mock('@/components/loads/DocumentChangeRecoveryPanel',()=>({DocumentChangeRecoveryPanel:()=>null}));
vi.mock('@/hooks/useLoadDocumentChanges',()=>({useLoadDocumentChanges:()=>({isPending:false,pending:[],recoveryError:null})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc}}));
let db:PGlite,client:QueryClient;const l='71000000-0000-4000-8000-000000000001',d='91000000-0000-4000-8000-000000000001';
beforeAll(async()=>{db=await createLoadReleaseDatabase();},60000);
afterAll(async()=>{await db?.close();vi.unstubAllGlobals();});
beforeEach(async()=>{
 vi.clearAllMocks();localStorage.clear();await db.exec('begin');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);
 client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
 Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(_key:string,work:()=>Promise<unknown>)=>work()}});
 mock.rpc.mockImplementation((name:string,args:{_payload:unknown})=>({abortSignal:async()=>{
  if(name!=='apply_load_aggregate_command')throw Error('Unexpected individual-note writer');
  try{return {data:(await operationRpc<{result:unknown}>(db,'select apply_load_aggregate_command($1::jsonb) result',[JSON.stringify(args._payload)])).rows[0].result,error:null};}
  catch(error){return {data:null,error};}
 }}));
});
afterEach(async()=>{cleanup();client.clear();await db.exec('rollback');localStorage.clear();});
it.each([false,true])('excludes the entire load with one confirmation and preserves notes/history (held=%s)',async held=>{
 await db.query("insert into loads(id,tenant_id,load_number,status,version) values($1,$2,'QA','ready',1)",[l,i.tenant]);
 await db.query("insert into fiscal_documents(id,tenant_id,document_type,status,invoice_number,product_summary,pallet_count,weight_kg,value) values($1,$2,'inbound','confirmed','QA-991','Produto QA',1,10,123)",[d,i.tenant]);
 await changeDocuments(db,await documentChangePayload(db,'attach',l,[d]));
 if(held)await db.query('update loads set on_hold=true where id=$1',[l]);
 const load=(await db.query<Load>('select * from loads where id=$1',[l])).rows[0];
 render(<QueryClientProvider client={client}><LoadRemovalAction load={load} documentIds={[d]}/></QueryClientProvider>);
 fireEvent.click(screen.getByRole('button',{name:'Excluir carga / Liberar notas'}));expect(mock.rpc).not.toHaveBeenCalled();
 if(held)expect(screen.getByRole('note')).toHaveTextContent('carga em espera');
 fireEvent.click(screen.getByRole('button',{name:'Confirmar exclusão e liberar notas'}));
 await waitFor(()=>expect(mock.success).toHaveBeenCalledWith(expect.stringContaining('Notas disponíveis')));
 expect(mock.rpc).toHaveBeenCalledTimes(1);expect(mock.rpc.mock.calls[0][1]._payload.action).toBe('delete');
 expect((await db.query('select load_id,value,status from fiscal_documents where id=$1',[d])).rows[0]).toMatchObject({load_id:null,value:'123',status:'confirmed'});
 expect((await db.query<{operational_archived_at:Date}>('select operational_archived_at from loads where id=$1',[l])).rows[0].operational_archived_at).toBeTruthy();
 expect((await db.query<{held:boolean}>("select (before_snapshot#>>'{load,on_hold}')::boolean held from private.operational_load_archives where load_id=$1",[l])).rows[0].held).toBe(held);
 expect(mock.navigate).toHaveBeenCalledWith('/loads');
});

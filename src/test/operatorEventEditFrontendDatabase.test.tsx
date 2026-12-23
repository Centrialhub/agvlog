import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import type {PGlite} from '@electric-sql/pglite';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {beforeAll,beforeEach,afterEach,afterAll,expect,it,vi} from 'vitest';
import type {OperationalEvent} from '@/hooks/useOperationalEvents';
import {OperatorEventEdit} from '@/components/operational-events/OperatorEventEdit';
import {createOperatorEventDatabase,inconsistentResolvedEvent} from './helpers/operatorEventDatabase';
import {operationIds as i,operationRpc} from './helpers/operationOutcomeDatabase';
vi.hoisted(async()=>{const {Blob,File}=await import('node:buffer');vi.stubGlobal('Blob',Blob);vi.stubGlobal('File',File);});
const mock=vi.hoisted(()=>({rpc:vi.fn(),toast:vi.fn(),closed:vi.fn(),loseReply:false,currentRole:'operator',currentOutcome:true}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:i.operator}})}));
vi.mock('@/hooks/useTenant',()=>({useTenant:()=>({currentTenant:{id:i.tenant},currentRole:mock.currentRole})}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:mock.toast})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mock.rpc}}));
vi.mock('@/hooks/useOperationDocumentOutcomes',()=>({useOperationDocumentContext:()=>({data:{current_outcome_id:mock.currentOutcome?'existing-outcome':null},isFetching:false})}));
vi.mock('@/components/loads/OperationOutcomeRecoveryPanel',()=>({OperationOutcomeRecoveryPanel:()=>null}));
vi.mock('@/components/loads/OperationCorrectionDialog',()=>({OperationCorrectionDialog:({documentId}:{documentId:string})=><div role="dialog">Correção auditada: {documentId}</div>}));
vi.mock('@/components/loads/OperationOutcomeDialog',()=>({OperationOutcomeDialog:({documentId,outcome}:{documentId:string;outcome:string})=><div role="dialog">Resultado inicial: {documentId} {outcome}</div>}));
vi.mock('@/components/loads/RedeliveryDialog',()=>({RedeliveryDialog:({documentId}:{documentId:string})=><div role="dialog">Reentrega da nota: {documentId}</div>}));
let db:PGlite;let client:QueryClient;
beforeAll(async()=>{({db}=await createOperatorEventDatabase());await db.exec(readFileSync('supabase/migrations/20261215102733_operator_event_amendments.sql','utf8'));},40000);
beforeEach(async()=>{
 vi.clearAllMocks();mock.loseReply=false;mock.currentRole='operator';mock.currentOutcome=true;localStorage.clear();await db.exec('begin');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[i.operator]);client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
 Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(_key:string,work:()=>Promise<unknown>)=>work()}});
 mock.rpc.mockImplementation((name:string,args:Record<string,unknown>)=>({abortSignal:async()=>{
  try{const result=name==='get_operator_event_edit_context_v1'
   ?await operationRpc<{result:unknown}>(db,'select get_operator_event_edit_context_v1($1,$2) result',[args._tenant_id,args._event_id])
   :await operationRpc<{result:unknown}>(db,'select amend_operator_event_v1($1::jsonb) result',[JSON.stringify(args._payload)]);
   if(name==='amend_operator_event_v1'&&mock.loseReply){mock.loseReply=false;return {data:null,error:{message:'Resposta perdida'}};}
   return {data:result.rows[0].result,error:null};
  }catch(error){return {data:null,error};}
 }}));
});
afterEach(async()=>{cleanup();client.clear();await db.exec('rollback');});afterAll(async()=>{await db?.close();vi.unstubAllGlobals();});
function show(eventId=inconsistentResolvedEvent){return render(<QueryClientProvider client={client}><OperatorEventEdit event={{id:eventId,tenant_id:i.tenant,resolved_at:'2026-12-14T12:00:00Z'} as OperationalEvent} onConfirmed={mock.closed}/></QueryClientProvider>);}
async function open(){fireEvent.click(screen.getByRole('button',{name:'Editar ocorrência / baixa'}));const d=await screen.findByRole('dialog');await within(d).findByLabelText('Relato corrigido');return d;}
function fill(d:HTMLElement){fireEvent.change(within(d).getByLabelText('Relato corrigido'),{target:{value:'Conferência corrigida pela equipe do galpão'}});fireEvent.change(within(d).getByLabelText('Motivo da alteração'),{target:{value:'Conferência documental com o motorista'}});}
it('saves a resolved event through real SQL and closes only after matching server confirmation',async()=>{
 show();const d=await open();fill(d);fireEvent.click(within(d).getByRole('button',{name:'Salvar edição do relato'}));await waitFor(()=>expect(mock.closed).toHaveBeenCalledTimes(1));
 expect((await db.query('select description from operational_events where id=$1',[inconsistentResolvedEvent])).rows[0]).toEqual({description:'Conferência corrigida pela equipe do galpão'});
 expect((await db.query('select count(*)::int n from private.operational_event_amendments')).rows[0]).toEqual({n:1});expect(localStorage.length).toBe(0);
});
it('preserves the exact request on lost acknowledgment and recovers it after remount without another amendment',async()=>{
 mock.loseReply=true;const view=show();const d=await open();fill(d);fireEvent.click(within(d).getByRole('button',{name:'Salvar edição do relato'}));await within(d).findByRole('button',{name:'Recuperar edição pendente'});
 expect(mock.closed).not.toHaveBeenCalled();expect(localStorage.length).toBe(1);view.unmount();show();const reopened=await open();fireEvent.click(within(reopened).getByRole('button',{name:'Recuperar edição pendente'}));await waitFor(()=>expect(mock.closed).toHaveBeenCalledTimes(1));
 const writes=mock.rpc.mock.calls.filter(([name])=>name==='amend_operator_event_v1');expect(writes[1][1]).toEqual(writes[0][1]);
 expect((await db.query('select count(*)::int n from private.operational_event_amendments')).rows[0]).toEqual({n:1});expect(localStorage.length).toBe(0);
});
it('makes no client-side permission expansion for drivers or clients',()=>{mock.currentRole='driver';show();expect(screen.queryByRole('button',{name:'Editar ocorrência / baixa'})).toBeNull();expect(mock.rpc).not.toHaveBeenCalled();});
it('does not let an obsolete form replace a newer edit',async()=>{
 show();const d=await open();fill(d);await db.query("update operational_events set description='Outra correção simultânea' where id=$1",[inconsistentResolvedEvent]);
 fireEvent.click(within(d).getByRole('button',{name:'Salvar edição do relato'}));await within(d).findByRole('button',{name:'Carregar versão atual'});expect(mock.closed).not.toHaveBeenCalled();
 expect(within(d).getByLabelText('Motivo da alteração')).toHaveValue('Conferência documental com o motorista');expect(localStorage.length).toBe(0);
});
async function twoNoteEvent(){const event=randomUUID();await db.query("update fiscal_documents set client_id=$1,invoice_number=case when id=$2 then '111' else '222' end where load_id=$3",[i.client,i.doc,i.load]);await db.query(`insert into operational_events(id,tenant_id,load_id,client_id,event_type,severity,description,created_at,updated_at,visible_to_client,client_action_required)
 values($1,$2,$3,$4,'delivered','low','Entrega do motorista',now(),now(),false,false)`,[event,i.tenant,i.load,i.client]);return event;}
it('requires explicit NF selection for a multi-note client and routes only that note to the audited correction',async()=>{
 show(await twoNoteEvent());const d=await open();const button=within(d).getByRole('button',{name:'Corrigir resultado'});expect(button).toBeDisabled();
 expect(within(d).queryByRole('link',{name:'Corrigir foto do canhoto'})).toBeNull();
 fireEvent.change(within(d).getByLabelText('Nota fiscal'),{target:{value:i.doc2}});await waitFor(()=>expect(button).toBeEnabled());
 expect(within(d).getByRole('link',{name:'Corrigir foto do canhoto'})).toHaveAttribute('href',`/delivery-receipts?nf=222&load_id=${i.load}`);
 fireEvent.click(button);
 expect(await screen.findByText(`Correção auditada: ${i.doc2}`)).toBeVisible();expect(mock.rpc.mock.calls.filter(([name])=>name==='amend_operator_event_v1')).toHaveLength(0);
});
it('routes reentrega separately, without changing a report label into an authorization',async()=>{
 show(await twoNoteEvent());const d=await open();fireEvent.change(within(d).getByLabelText('Nota fiscal'),{target:{value:i.doc}});const button=within(d).getByRole('button',{name:'Reentrega'});await waitFor(()=>expect(button).toBeEnabled());fireEvent.click(button);
 expect(await screen.findByText(`Reentrega da nota: ${i.doc}`)).toBeVisible();expect(mock.rpc.mock.calls.filter(([name])=>name==='amend_operator_event_v1')).toHaveLength(0);
});

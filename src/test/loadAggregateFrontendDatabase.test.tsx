import { useState } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLoadAggregateCommand } from '@/hooks/useLoadAggregateCommand';
import { useUpdateLoad } from '@/hooks/useLoads';
import { pendingLoadAggregateCommand, createLoadAggregateOutbox, rejectedLoadUpdateDrafts } from '@/lib/loads/loadAggregateOutbox';
import { applyLoadCommand, createLoadAggregateDatabase, loadAggregateIds as i,seedLoad } from './helpers/loadAggregateDatabase';

vi.hoisted(async () => {
  const { Blob, File } = await import('node:buffer');
  vi.stubGlobal('Blob', Blob); vi.stubGlobal('File', File);
});

const mock = vi.hoisted(() => ({
  rpc: vi.fn(), tenant: '', actor: '', lostReplies: 0, delay: false,
  release: null as null | (() => void),
}));
vi.mock('@/hooks/useTenant', () => ({ useTenant: () => ({ currentTenant: { id: mock.tenant, name: 'Empresa QA' } }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: mock.actor } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mock.rpc } }));

let db: PGlite;
let client: QueryClient;
let transport: Promise<unknown> = Promise.resolve();

it('carries editable operational fields through useUpdateLoad, durable command validation and the real SQL writer',async()=>{
 await seedLoad(db);
 const {result}=renderHook(useUpdateLoad,{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});
 await act(async()=>{await result.current.mutateAsync({id:i.load,expectedVersion:1,actual_load_at:'2026-11-10T09:00:00Z',
  gate_departure_at:'2026-11-10T10:00:00Z',arrival_at:'2026-11-11T11:00:00Z',driver_type:'Agregado',monitor_responsible:'Operação QA',monitored:true});});
 expect((await db.query('select driver_type,monitor_responsible,monitored,version,status from public.loads where id=$1',[i.load])).rows[0])
  .toEqual({driver_type:'Agregado',monitor_responsible:'Operação QA',monitored:true,version:2,status:'planned'});
 expect(mock.rpc.mock.calls[0][1]._payload.changes).toMatchObject({actual_load_at:'2026-11-10T09:00:00Z',monitored:true});
});

beforeAll(async () => { db = await createLoadAggregateDatabase(); }, 40_000);
afterAll(async () => { await db?.close(); vi.unstubAllGlobals(); });
beforeEach(async () => {
  await db.exec('begin');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [i.operator]);
  localStorage.clear(); vi.clearAllMocks();
  mock.tenant = i.tenant; mock.actor = i.operator; mock.lostReplies = 0; mock.delay = false; mock.release = null;
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  Object.defineProperty(navigator, 'locks', {
    configurable: true, value: { request: async (_key: string, work: () => Promise<unknown>) => work() },
  });
  mock.rpc.mockImplementation((name: string, args: { _payload: unknown }) => {
    let pending: Promise<unknown> | undefined;
    const run = () => {
      if (pending) return pending;
      const work = async () => {
        try {
          if (name !== 'apply_load_aggregate_command') throw new Error(`Unexpected RPC ${name}`);
          if (mock.delay) { mock.delay = false; await new Promise<void>(resolve => { mock.release = resolve; }); }
          await db.query("select set_config('request.jwt.claim.sub',$1,false)", [mock.actor]);
          await db.exec('savepoint command_transport');
          let data;try{data=await applyLoadCommand(db,args._payload);await db.exec('release savepoint command_transport');}catch(error){await db.exec('rollback to savepoint command_transport;release savepoint command_transport');throw error;}
          if (mock.lostReplies > 0) {
            mock.lostReplies -= 1;
            return { data: null, error: { message: 'Resposta perdida após confirmação no banco' } };
          }
          return { data, error: null };
        } catch (error) { return { data: null, error }; }
      };
      pending = transport.then(work, work); transport = pending; return pending;
    };
    return {
      abortSignal: run,
      then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => run().then(resolve, reject),
    };
  });
});
afterEach(async () => {
  mock.release?.(); cleanup(); client.clear(); await transport; await db.exec('rollback;reset role'); localStorage.clear();
});

function Harness() {
  const command = useLoadAggregateCommand();
  const [message, setMessage] = useState('');
  const submit = async () => {
    try {
      const result = await command.submit({ action: 'create', changes: { destination: 'Cliente React QA' } });
      setMessage(`ok:${'load' in result ? String(result.load.load_number) : ''}:${'load_id' in result ? result.load_id : ''}`);
    } catch (error) { setMessage((error as Error).message); }
  };
  const recover = async () => {
    try {
      const result = await command.recover();
      setMessage(`recovered:${'load_id' in result ? result.load_id : ''}`);
    } catch (error) { setMessage((error as Error).message); }
  };
  return <div>
    <button type="button" onClick={submit} disabled={command.isPending || !!command.pending || !!command.recoveryError}>
      {command.isPending ? 'Salvando…' : 'Criar carga'}
    </button>
    <button type="button" onClick={recover} disabled={command.isPending || !command.pending || !!command.recoveryError}>Recuperar carga</button>
    {command.pending && <span>Alteração sem confirmação</span>}
    {command.recoveryError && <div role="alert">{command.recoveryError}</div>}
    <output>{message}</output>
  </div>;
}
const renderHarness = () => render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>);

describe('load aggregate frontend backed by the real SQL command', { timeout: 15_000 }, () => {
  it('uses only the canonical RPC and accepts a compatible confirmation', async () => {
    renderHarness(); fireEvent.click(screen.getByRole('button', { name: 'Criar carga' }));
    await waitFor(() => expect(screen.getByText(/^ok:1001:/)).toBeInTheDocument());
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(mock.rpc.mock.calls[0][0]).toBe('apply_load_aggregate_command');
    expect((await db.query('select count(*)::int n from private.load_aggregate_commands')).rows[0]).toEqual({ n: 1 });
  });

  it('automatically replays a lost acknowledgement with the exact same request UUID', async () => {
    mock.lostReplies = 1; renderHarness(); fireEvent.click(screen.getByRole('button', { name: 'Criar carga' }));
    await waitFor(() => expect(screen.getByText(/^ok:/)).toBeInTheDocument());
    expect(mock.rpc).toHaveBeenCalledTimes(2);
    const requests = mock.rpc.mock.calls.map(([, args]) => args._payload.request_id);
    expect(requests[0]).toBe(requests[1]);
    expect((await db.query('select count(*)::int n from private.load_aggregate_commands')).rows[0]).toEqual({ n: 1 });
    expect(pendingLoadAggregateCommand(localStorage, i.tenant, i.operator)).toBeNull();
  });

  it('keeps an uncertain command after both automatic attempts and recovers it later', async () => {
    mock.lostReplies = 2; renderHarness(); fireEvent.click(screen.getByRole('button', { name: 'Criar carga' }));
    await screen.findByText('Resposta perdida após confirmação no banco');
    const request = pendingLoadAggregateCommand(localStorage, i.tenant, i.operator)!.payload.request_id;
    expect(screen.getByRole('button', { name: 'Criar carga' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Recuperar carga' }));
    await waitFor(() => expect(screen.getByText(/^recovered:/)).toBeInTheDocument());
    expect(mock.rpc.mock.calls.map(([, args]) => args._payload.request_id)).toEqual([request, request, request]);
    expect(pendingLoadAggregateCommand(localStorage, i.tenant, i.operator)).toBeNull();
  });

  it('disables duplicate submission while the command is in flight', async () => {
    mock.delay = true; renderHarness(); fireEvent.click(screen.getByRole('button', { name: 'Criar carga' }));
    expect(await screen.findByRole('button', { name: 'Salvando…' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Salvando…' }));
    expect(mock.rpc).toHaveBeenCalledTimes(1); mock.release?.();
    await waitFor(() => expect(screen.getByText(/^ok:/)).toBeInTheDocument());
  });

  it('fails closed when the durable outbox is incompatible', () => {
    localStorage.setItem(`agvlog:load-aggregate:v0:${i.tenant}:${i.operator}`, '{}');
    renderHarness();
    expect(screen.getByRole('alert')).toHaveTextContent('Recuperação da alteração de carga indisponível');
    expect(screen.getByRole('button', { name: 'Criar carga' })).toBeDisabled();
    expect(mock.rpc).not.toHaveBeenCalled();
  });
});

it('refreshes grouping catalogs and the pending-note count after a confirmed load deletion',async()=>{
 await seedLoad(db);const keys=['pending_docs_count','pending_fiscal_docs','new_load_available_fiscal_docs','load_documents'];
 for(const key of keys)client.setQueryData([key,i.tenant],1);
 const {result}=renderHook(useLoadAggregateCommand,{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});
 await act(async()=>{await result.current.submit({action:'delete',load_id:i.load,expected_version:1,reason:'Replanejar composição QA'});});
 for(const key of keys)expect(client.getQueryState([key,i.tenant])?.isInvalidated).toBe(true);
});

it('releases a recovered stale update only after native CAS rejection and preserves the draft for review',async()=>{
 await seedLoad(db);const outbox=createLoadAggregateOutbox({storage:localStorage,uuid:()=>crypto.randomUUID(),assertContext:()=>{},changed:()=>{},lock:async(_key,work)=>work(),send:async()=>({data:null,error:{message:'network offline'}})});
 await expect(outbox.submit(i.tenant,i.operator,{action:'update',load_id:i.load,expected_version:1,changes:{notes:'Rascunho do operador'}})).rejects.toBeTruthy();
 await applyLoadCommand(db,{schema_version:1,tenant_id:i.tenant,request_id:crypto.randomUUID(),action:'update',load_id:i.load,expected_version:1,changes:{notes:'Atualização de outra sessão'}});
 const {result}=renderHook(useLoadAggregateCommand,{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});
 await act(async()=>{await expect(result.current.recover()).rejects.toThrow('rascunho foi preservado');});
 expect(pendingLoadAggregateCommand(localStorage,i.tenant,i.operator)).toBeNull();expect(rejectedLoadUpdateDrafts(localStorage,i.tenant,i.operator)[0].payload).toMatchObject({changes:{notes:'Rascunho do operador'}});
 expect((await db.query('select notes,version from loads where id=$1',[i.load])).rows[0]).toEqual({notes:'Atualização de outra sessão',version:2});
 await act(async()=>{await result.current.submit({action:'update',load_id:i.load,expected_version:2,changes:{notes:'Edição revisada'}});});
 expect((await db.query('select notes,version from loads where id=$1',[i.load])).rows[0]).toEqual({notes:'Edição revisada',version:3});
});
it('recovers a committed update even after another session changed the load, without applying it again',async()=>{
 await seedLoad(db);const {result}=renderHook(useLoadAggregateCommand,{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});mock.lostReplies=2;
 await act(async()=>{await expect(result.current.submit({action:'update',load_id:i.load,expected_version:1,changes:{notes:'Primeira edição'}})).rejects.toBeTruthy();});
 await applyLoadCommand(db,{schema_version:1,tenant_id:i.tenant,request_id:crypto.randomUUID(),action:'update',load_id:i.load,expected_version:2,changes:{notes:'Edição posterior'}});
 await act(async()=>{await result.current.recover();});expect(rejectedLoadUpdateDrafts(localStorage,i.tenant,i.operator)).toHaveLength(0);
 expect((await db.query('select notes,version from loads where id=$1',[i.load])).rows[0]).toEqual({notes:'Edição posterior',version:3});
});

it('saves and recovers load B through native SQL without touching the uncertain request for load A',async()=>{
 const other='70000000-0000-4000-8000-000000000099';await seedLoad(db);await seedLoad(db,other,'1002');
 const offline=createLoadAggregateOutbox({storage:localStorage,uuid:()=>crypto.randomUUID(),assertContext:()=>{},changed:()=>{},lock:async(_key,work)=>work(),send:async()=>({data:null,error:{message:'offline'}})});
 await expect(offline.submit(i.tenant,i.operator,{action:'update',load_id:i.load,expected_version:1,changes:{notes:'Draft A'}})).rejects.toBeTruthy();
 const original=localStorage.getItem('agvlog:load-aggregate:v1:'+i.tenant+':'+i.operator);
 const {result}=renderHook(()=>({scoped:useLoadAggregateCommand(other),update:useUpdateLoad()}),{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});
 expect(result.current.scoped.pending).toBeNull();
 await act(async()=>{await result.current.update.mutateAsync({id:other,expectedVersion:1,notes:'Saved B'});});
 expect(localStorage.getItem('agvlog:load-aggregate:v1:'+i.tenant+':'+i.operator)).toBe(original);
 mock.lostReplies=2;await act(async()=>{await expect(result.current.scoped.submit({action:'update',load_id:other,expected_version:2,changes:{notes:'Recovered B'}})).rejects.toBeTruthy();});
 expect(result.current.scoped.pending?.payload).toMatchObject({load_id:other});const request=result.current.scoped.pending!.payload.request_id;
 await act(async()=>{await result.current.scoped.recover();});
 expect(mock.rpc.mock.calls.at(-1)?.[1]._payload.request_id).toBe(request);expect(result.current.scoped.pending).toBeNull();
 expect(localStorage.getItem('agvlog:load-aggregate:v1:'+i.tenant+':'+i.operator)).toBe(original);
 expect((await db.query('select notes,version from loads where id=$1',[other])).rows[0]).toEqual({notes:'Recovered B',version:3});
 expect((await db.query('select notes,version from loads where id=$1',[i.load])).rows[0]).toEqual({notes:null,version:1});
 expect((await db.query('select count(*)::int n from private.load_aggregate_commands')).rows[0]).toEqual({n:2});
},15000);

import { isRecord } from '@/lib/loads/operationDocumentOutcome';
import {
  loadAggregateCommandSchema, parseLoadAggregateResult,
  type LoadAggregateCommand, type LoadAggregateCommandInput, type LoadAggregateResult,
} from './loadAggregateCommands';

export const LOAD_AGGREGATE_COMMAND_CHANGED = 'agvlog:load-aggregate-changed';
export const LOAD_AGGREGATE_STALE_DRAFT_MESSAGE = 'Edição não aplicada: a carga foi atualizada antes da gravação. Seu rascunho foi preservado. Confira os valores atuais e salve novamente.';
const keyFor = (tenant: string, actor: string) => `agvlog:load-aggregate:v1:${tenant}:${actor}`;
const rejectedPrefix = (tenant: string, actor: string) => `agvlog:load-aggregate-rejected:v1:${tenant}:${actor}:`;
const unavailable = () => new Error('Recuperação da alteração de carga indisponível. Nenhum novo pedido foi enviado.');

export interface PendingLoadAggregateCommand {
  version: 1;
  tenantId: string;
  actorId: string;
  createdAt: string;
  payload: LoadAggregateCommand;
}

const queueKeyFor=(tenant:string,actor:string)=>`agvlog:load-aggregate:v2:${tenant}:${actor}`;
export function loadAggregateAffects(command:LoadAggregateCommand|LoadAggregateCommandInput,loadId:string){
 return command.action==='create'||(command.action==='delete_many'?command.targets.some(t=>t.load_id===loadId):command.load_id===loadId);
}
const conflicts=(a:LoadAggregateCommand,b:LoadAggregateCommandInput)=>a.action==='create'||b.action==='create'||(b.action==='delete_many'?b.targets.some(t=>loadAggregateAffects(a,t.load_id)):loadAggregateAffects(a,b.load_id));
function storedCommands(storage:Storage,tenant:string,actor:string):Array<{row:PendingLoadAggregateCommand;kind:'legacy'|'queue'}>{
 try{
  const legacyKey=keyFor(tenant,actor),queueKey=queueKeyFor(tenant,actor);
  for(let index=0;index<storage.length;index++){const key=storage.key(index);if(key?.startsWith('agvlog:load-aggregate:')&&key.endsWith(`:${tenant}:${actor}`)&&key!==legacyKey&&key!==queueKey)throw unavailable();}
  const validate=(row:unknown):PendingLoadAggregateCommand=>{if(!isRecord(row)||row.version!==1||row.tenantId!==tenant||row.actorId!==actor||typeof row.createdAt!=='string'||!Number.isFinite(Date.parse(row.createdAt)))throw unavailable();const payload=loadAggregateCommandSchema.parse(row.payload);if(payload.tenant_id!==tenant)throw unavailable();return {...row,payload} as PendingLoadAggregateCommand;};
  const result:Array<{row:PendingLoadAggregateCommand;kind:'legacy'|'queue'}>=[];
  const legacy=storage.getItem(legacyKey);if(legacy){if(legacy.length>1_000_000)throw unavailable();result.push({row:validate(JSON.parse(legacy)),kind:'legacy'});}
  const raw=storage.getItem(queueKey);if(raw){if(raw.length>1_000_000)throw unavailable();const queue=JSON.parse(raw);if(!isRecord(queue)||queue.version!==2||queue.tenantId!==tenant||queue.actorId!==actor||!Array.isArray(queue.commands)||queue.commands.length>100)throw unavailable();for(const row of queue.commands)result.push({row:validate(row),kind:'queue'});}
  if(new Set(result.map(e=>e.row.payload.request_id)).size!==result.length)throw unavailable();return result;
 }catch{throw unavailable();}
}
export function pendingLoadAggregateCommands(storage:Storage,tenant:string,actor:string){return storedCommands(storage,tenant,actor).map(e=>e.row);}
export function pendingLoadAggregateCommand(storage:Storage,tenant:string,actor:string,loadId?:string):PendingLoadAggregateCommand|null{return pendingLoadAggregateCommands(storage,tenant,actor).find(row=>!loadId||loadAggregateAffects(row.payload,loadId))||null;}
function writeQueue(storage:Storage,tenant:string,actor:string,commands:PendingLoadAggregateCommand[]){
 const key=queueKeyFor(tenant,actor);if(!commands.length){storage.removeItem(key);if(storage.getItem(key)!==null)throw unavailable();return;}
 if(commands.length>100)throw unavailable();const raw=JSON.stringify({version:2,tenantId:tenant,actorId:actor,commands});if(raw.length>1_000_000)throw unavailable();storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw unavailable();
}

interface Dependencies {
  storage: Storage;
  uuid: () => string;
  assertContext: () => void;
  changed: () => void;
  lock: <T>(key: string, work: () => Promise<T>) => Promise<T>;
  send: (payload: LoadAggregateCommand) => Promise<{ data: unknown; error: unknown }>;
}

export function rejectedLoadUpdateDrafts(storage: Storage, tenant: string, actor: string): PendingLoadAggregateCommand[] {
  const rows: PendingLoadAggregateCommand[] = [];
  try {
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(rejectedPrefix(tenant, actor))) continue;
    try {
      const row = JSON.parse(storage.getItem(key) || 'null');
      const payload = loadAggregateCommandSchema.parse(row?.payload);
      if (row.version === 1 && row.tenantId === tenant && row.actorId === actor && payload.tenant_id === tenant
          && payload.action === 'update' && key === rejectedPrefix(tenant, actor) + payload.request_id
          && typeof row.createdAt === 'string' && Number.isFinite(Date.parse(row.createdAt))) rows.push({ ...row, payload });
    } catch { /* Unreadable drafts stay preserved and are never replayed as commands. */ }
  }
  } catch { /* Draft visibility must never prevent pending-command recovery. */ }
  return rows.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
}

const errorCode = (error: unknown) => isRecord(error) ? String(error.code ?? '') : '';
const retryableTransport = (error: unknown) => {
  const code = errorCode(error);
  const message = isRecord(error) ? String(error.message ?? '') : error instanceof Error ? error.message : '';
  return !code || code === '57014' || /fetch|network|timeout|abort/i.test(message);
};

export function createLoadAggregateOutbox(deps: Dependencies) {
  let inFlight: Promise<LoadAggregateResult> | null = null;
  let flightSignature: string | null = null;
  const run = (tenant: string, actor: string, input?: LoadAggregateCommandInput, requestId?: string) => {
    const signature = JSON.stringify([tenant, actor, input, requestId]);
    if (inFlight) {
      if (flightSignature === signature) return inFlight;
      return Promise.reject(new Error('Aguarde a confirmação da alteração em andamento.'));
    }
    const key = keyFor(tenant, actor);
    const work = deps.lock(key, async () => {
      deps.assertContext();
      const entries = storedCommands(deps.storage, tenant, actor);
      if (input && entries.some(e => conflicts(e.row.payload, input))) throw new Error('Há uma alteração sem confirmação nesta carga. Recupere o pedido da carga antes de iniciar outra edição.');
      let entry = input ? undefined : entries.find(e => !requestId || e.row.payload.request_id === requestId);
      let row = entry?.row;
      const uncertain = !!row;
      if (!row) {
        if (!input) throw new Error('Nenhuma alteração de carga pendente nesta sessão.');
        row = {
          version: 1,
          tenantId: tenant,
          actorId: actor,
          createdAt: new Date().toISOString(),
          payload: loadAggregateCommandSchema.parse({
            ...input, schema_version: 1, tenant_id: tenant, request_id: deps.uuid(),
          }),
        };
        try {if(entries.length){writeQueue(deps.storage,tenant,actor,[...entries.filter(e=>e.kind==='queue').map(e=>e.row),row]);entry={row,kind:'queue'};}else{const raw=JSON.stringify(row);if(raw.length>1_000_000)throw unavailable();deps.storage.setItem(key,raw);if(deps.storage.getItem(key)!==raw)throw unavailable();entry={row,kind:'legacy'};}}catch{throw unavailable();}
        deps.changed();
      }

      const forget = () => {
        try {if(entry?.kind==='queue'){writeQueue(deps.storage,tenant,actor,storedCommands(deps.storage,tenant,actor).filter(e=>e.kind==='queue'&&e.row.payload.request_id!==row!.payload.request_id).map(e=>e.row));}else{const current=pendingLoadAggregateCommands(deps.storage,tenant,actor).find(r=>r.payload.request_id===row!.payload.request_id);if(!current)throw unavailable();deps.storage.removeItem(key);if(deps.storage.getItem(key)!==null)throw unavailable();}}catch{throw unavailable();}
        deps.changed();
      };
      const send = () => {
        deps.assertContext();
        return deps.send(row!.payload);
      };

      let response = await send();
      if (response.error && retryableTransport(response.error)) response = await send();
      deps.assertContext();
      if (response.error) {
        const code = errorCode(response.error);
        // The canonical writer serializes this exact actor/request, checks its committed
        // ledger first, then raises this CAS rejection before writing. A matching replay
        // would have returned its original ACK even if the load changed afterwards.
        if (code === '40001' && isRecord(response.error) && response.error.message === 'load_revision_conflict'
            && row.payload.action === 'update') {
          const archiveKey = rejectedPrefix(tenant, actor) + row.payload.request_id;
          const encoded = JSON.stringify(row);
          try {
            deps.storage.setItem(archiveKey, encoded);
            if (deps.storage.getItem(archiveKey) !== encoded) throw unavailable();
          } catch { throw unavailable(); }
          forget();
          throw new Error(LOAD_AGGREGATE_STALE_DRAFT_MESSAGE);
        }
        if (!uncertain && (/^(22|23)/.test(code)
            || ['40001', '40P01', '55P03', '42501', '55000'].includes(code))) forget();
        throw response.error;
      }
      const result = parseLoadAggregateResult(response.data, row.payload);
      forget();
      return result;
    });
    inFlight = work; flightSignature=signature;
    void work.finally(() => {
      if (inFlight === work) {inFlight = null;flightSignature=null;}
      deps.changed();
    }).catch(() => {});
    return work;
  };
  return {
    submit: (tenant: string, actor: string, input: LoadAggregateCommandInput) => run(tenant, actor, input),
    recover: (tenant: string, actor: string, requestId?: string) => run(tenant, actor, undefined, requestId),
  };
}

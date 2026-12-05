import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useTenant } from '@/hooks/useTenant';
import { supabase } from '@/integrations/supabase/client';
import {requestWithDeadline} from '@/lib/requestWithDeadline';
import type { Json } from '@/integrations/supabase/types';
import {
  DRIVER_OFFLINE_OUTBOX_CHANGED,
  driverOfflineOutbox,
  type DriverOfflineEnvelope,
} from '@/lib/driver/driverOfflineOutbox';
import {
  createDriverOperationalCommandService,
  type DriverOperationalCommand,
} from '@/lib/driver/driverOperationalOffline';

type RpcError = Error & { code?: string; retryable?: boolean };
type RpcResult = PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
const rpc = ((name: unknown, args: unknown) => ((supabase.rpc as unknown as (name: unknown, args: unknown) => unknown).bind(supabase))(name, args)) as unknown as (name: string, args: Record<string, unknown>) => RpcResult;
let operationalSessionRefresh:Promise<boolean>|null=null;

function isAuthorizationError(error:{code?:string;message?:string}|null):boolean{
  if(!error)return false;
  return error.code==='401'||error.code==='42501'||/\b(jwt|token|sess[aã]o)\b.*\b(expir|invalid|ausente)|unauthorized/i.test(error.message??'');
}

async function refreshOperationalSession():Promise<boolean>{
  if(!operationalSessionRefresh)operationalSessionRefresh=(async()=>{
    try{const response=await supabase.auth.refreshSession();return !response.error&&!!response.data.session;}
    catch{return false;}
  })().finally(()=>{operationalSessionRefresh=null;});
  return operationalSessionRefresh;
}

async function send(record: DriverOfflineEnvelope<Json>) {
  const args={
    _tenant_id: record.tenantId,
    _request_id: record.id,
    _command: record.kind === 'journey' ? 'journey_event' : record.kind,
    _payload: record.payload,
  };
  const invoke=()=>requestWithDeadline(()=>rpc('driver_apply_offline_command_v1',args),20000);
  let {data,error}=await invoke();
  if(isAuthorizationError(error)&&await refreshOperationalSession())({data,error}=await invoke());
  if (error) {
    const failure = new Error(error.message || 'Não foi possível sincronizar o comando.') as RpcError;
    failure.code = error.code;
    failure.retryable = !error.code || ['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003','40001','55P03','40P01','57014'].includes(error.code);
    throw failure;
  }
  return data;
}

export function useDriverOperationalOffline(options: { autoRecover?: boolean } = {}) {
  const { user } = useAuth();
  const { currentTenant } = useTenant();
  const online = useOnlineStatus();
  const scope=`${currentTenant?.id}:${user?.id}`,latestScope=useRef(scope);latestScope.current=scope;
  const [commandScope,setCommandScope]=useState(scope),[error,setError]=useState<string|null>(null);
  const [pending, setPending] = useState(0);
  const [commands, setCommands] = useState<DriverOfflineEnvelope<Json>[]>([]);
  const [syncing, setSyncing] = useState(false);
  const service = useMemo(() => createDriverOperationalCommandService({
    outbox: driverOfflineOutbox,
    send,
    uuid: () => crypto.randomUUID(),
    now: () => new Date(),
    isOnline: () => navigator.onLine,
  }), []);
  useEffect(()=>{setCommands([]);setPending(0);setError(null);setCommandScope(scope);setSyncing(false);},[scope]);

  const refreshPending = useCallback(async () => {
    if (!currentTenant?.id || !user?.id) { setPending(0); setCommands([]); return; }
    try {
      const rows = await driverOfflineOutbox.list(currentTenant.id, user.id);
      if(latestScope.current!==scope)return;
      const operational = rows.filter(row => ['arrival', 'departure', 'journey', 'checklist', 'occurrence'].includes(row.kind));
      setCommands(operational);
      setPending(operational.length);
      setCommandScope(scope);setError(null);
    } catch {
      if(latestScope.current===scope)setError('Não foi possível ler os envios salvos. Abra Sincronização para conferir.');
    }
  }, [currentTenant?.id, user?.id,scope]);

  const recover = useCallback(async (includeNeedsAttention = false) => {
    if (!currentTenant?.id || !user?.id || !navigator.onLine) return { confirmed: 0, pending: 0 };
    setSyncing(true);
    try {
      const result = await service.recover(currentTenant.id, user.id, includeNeedsAttention);
      if(latestScope.current===scope){setPending(result.pending);setCommandScope(scope);setError(null);}
      return result;
    } catch(cause){
      if(latestScope.current===scope)setError(cause instanceof Error?cause.message:'Falha na sincronização.');
      throw cause;
    } finally {
      if(latestScope.current===scope)setSyncing(false);
    }
  }, [currentTenant?.id, service, user?.id,scope]);

  useEffect(() => {
    const refresh = () => { void refreshPending(); };
    window.addEventListener(DRIVER_OFFLINE_OUTBOX_CHANGED, refresh);
    void refreshPending();
    return () => window.removeEventListener(DRIVER_OFFLINE_OUTBOX_CHANGED, refresh);
  }, [refreshPending]);

  useEffect(() => {
    if(!online||!options.autoRecover)return;
    let active=true,running=false;
    const retry=()=>{if(!active||running)return;running=true;void recover().catch(()=>{}).finally(()=>{running=false;});};
    retry();const timer=setInterval(retry,15000);window.addEventListener('focus',retry);
    return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',retry);};
  }, [online, options.autoRecover, recover]);

  const submit = useCallback(async (command: DriverOperationalCommand) => {
    if (!currentTenant?.id || !user?.id) throw new Error('Sessão do motorista indisponível.');
    const result = await service.submit(currentTenant.id, user.id, command);
    await refreshPending();
    return result;
  }, [currentTenant?.id, refreshPending, service, user?.id]);

  return { submit, recover, pending:commandScope===scope?pending:0, commands:commandScope===scope?commands:[], syncing, online, error:commandScope===scope?error:null };
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenant } from './useTenant';
import { useAuth } from './useAuth';
import type { Tables } from '@/integrations/supabase/types';
import { requestWithDeadline } from '@/lib/requestWithDeadline';
import { callOperatorEventRpc, operationalEventError, operationalEventReadError, parseOperationalEventCreateContext, parseOperationalEventResolveContext,
  type OperationalEventBindings, type OperationalEventCommandResult, type OperationalEventCreateResult,
  type OperationalEventCreateCommand, type OperationalEventResolveCommand, type OperationalEventResolveResult } from '@/lib/operationalEvents/operatorEventCommands';
import { createOperationalEventOutbox, OPERATIONAL_EVENT_COMMAND_CHANGED,
  pendingOperationalEventCommand } from '@/lib/operationalEvents/operatorEventOutbox';
import { callOperationalEventPage, readAllOperationalEventPages } from '@/lib/operationalEvents/operatorEventPagination';
import { APP_TIME_ZONE, datePickerInputValue } from '@/lib/utils/formatDate';
import { operationalEventDateBounds } from '@/lib/operationalEvents/operationalEventDates';

export const EVENT_TYPES = [
  'missing_goods', 'missing_goods_fractional', 'wrong_quantity', 'client_refused', 'no_order',
  'expired_goods', 'near_expiration', 'damaged', 'wrong_address',
  'partial_delivery', 'return', 'wrong_product', 'boleto_extension', 'delivery_delay', 'other',
] as const;

export type OperationalEventType = typeof EVENT_TYPES[number];

export const EVENT_TYPE_LABELS: Record<string, string> = {
  delivered: 'Entregue',
  returned: 'Devolução',
  outros: 'Outros',
  refused: 'Recusada',
  failed: 'Não entregue',
  delivery_completed: 'Entrega concluída',
  delivery_failed: 'Entrega não realizada',
  entregue: 'Entregue',
  avaria: 'Avaria',
  devolucao_parcial: 'Devolução parcial',
  devolucao_total: 'Devolução total',
  cliente_recusou: 'Cliente recusou',
  cliente_estava_fora: 'Cliente ausente',
  chegada_no_cliente: 'Chegada ao cliente',
  solicitar_reentrega: 'Solicitação de reentrega',
  solicitar_desconto: 'Solicitação de desconto',
  atualizar_boleto: 'Atualização de boleto',
  coleta_realizada: 'Coleta realizada',
  missing_goods: 'Falta de Mercadoria (fechada)',
  missing_goods_fractional: 'Falta de Mercadoria (fracionado)',
  wrong_quantity: 'Quantidade Errada',
  client_refused: 'Cliente Fechado / Recusa',
  no_order: 'Cliente Não Fez o Pedido',
  expired_goods: 'Mercadoria Vencida',
  near_expiration: 'Produto Próximo do Vencimento',
  damaged: 'Avaria',
  wrong_address: 'Endereço Errado',
  partial_delivery: 'Entrega Parcial',
  return: 'Devolução',
  wrong_product: 'Mercadoria Invertida',
  boleto_extension: 'Prorrogação de Boleto',
  delivery_delay: 'Atraso na Entrega',
  other: 'Outro',
};

export const SEVERITY_LABELS: Record<string, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  critical: 'Crítica',
};

export type OperationalEvent = Omit<Tables<'operational_events'>, 'event_type'> & {
  event_type: OperationalEventType;
  loads?: { load_number: string } | null;
  drivers?: { id?: string; name: string } | null;
  clients?: { company_name: string } | null;
  vehicles?: { plate: string } | null;
  fiscal_documents?: {invoice_number: string | null} | null;
};

export type OperationalEventCreate = {
  event_type: string;
  severity: string;
  description: string;
  financial_impact?: number | null;
  visible_to_client?: boolean;
  client_action_required?: boolean;
  load_id?: string | null;
  order_id?: string | null;
  vehicle_id?: string | null;
  driver_id?: string | null;
  client_id?: string | null;
  dispatch_trip_id?: string | null;
  dispatch_stop_id?: string | null;
  fiscal_document_id?: string | null;
  proof_of_delivery_id?: string | null;
};
export type OperationalEventUpdate = { id: string; resolution: string };

export function useOperationalEvents() {
  const { currentTenant } = useTenant();
  const { user } = useAuth();
  return useQuery({
    refetchInterval:15000,
    refetchOnWindowFocus:'always',
    refetchOnReconnect:'always',
    queryKey: ['operational_events', currentTenant?.id, user?.id],
    queryFn: async () => {
      if (!currentTenant || !user) return [];
      const rows = await readAllOperationalEventPages(
        cursor => callOperationalEventPage({
          _tenant_id: currentTenant.id,
          _filters: { status: 'all' },
          _limit: 500,
          _cursor: cursor,
        }),
        currentTenant.id,
        user.id,
      );
      return rows as unknown as OperationalEvent[];
    },
    enabled: !!currentTenant && !!user,
  });
}

export interface OperationalEventsFilters {
  status?: 'all' | 'open' | 'resolved';
  type?: string;          // 'all' or one of EVENT_TYPES
  severity?: string;      // 'all' | 'low' | 'medium' | 'high' | 'critical'
  vehicleId?: string;     // 'all' or uuid
  dateFrom?: Date | null;
  dateTo?: Date | null;
  dateBasis?: 'created_at' | 'resolved_at';
  driverId?: string;      // 'all' or uuid
  clientId?: string;      // 'all' or uuid
  loadId?: string;        // 'all' or uuid
  impactMin?: number | null;
  impactMax?: number | null;
  hasImpact?: boolean;    // true => only impact > 0
  search?: string;
  responsibility?: 'all' | 'deposito' | 'transporte';
}

export function operationalEventFilters(filters: OperationalEventsFilters, timeZone = APP_TIME_ZONE): Record<string, unknown> {
  const result: Record<string, unknown> = { status: filters.status ?? 'all' };
  if (filters.type && filters.type !== 'all') result.type = filters.type;
  if (filters.severity && filters.severity !== 'all') result.severity = filters.severity;
  if (filters.vehicleId && filters.vehicleId !== 'all') result.vehicle_id = filters.vehicleId;
  if (filters.driverId && filters.driverId !== 'all') result.driver_id = filters.driverId;
  if (filters.clientId && filters.clientId !== 'all') result.client_id = filters.clientId;
  if (filters.loadId && filters.loadId !== 'all') result.load_id = filters.loadId;
  if (typeof filters.impactMin === 'number' && Number.isFinite(filters.impactMin)) result.impact_min = filters.impactMin;
  if (typeof filters.impactMax === 'number' && Number.isFinite(filters.impactMax)) result.impact_max = filters.impactMax;
  if (filters.hasImpact) result.has_impact = true;
  const bounds = operationalEventDateBounds(filters.dateFrom, filters.dateTo, timeZone);
  if (bounds.fromInclusive) result.date_from = bounds.fromInclusive;
  if (bounds.toInclusive) result.date_to = bounds.toInclusive;
  if (filters.dateBasis === 'resolved_at') result.date_basis = 'resolved_at';
  const search = filters.search?.trim();
  if (search) result.search = search;
  if (filters.responsibility && filters.responsibility !== 'all') result.responsibility = filters.responsibility;
  return result;
}

/**
 * Versão server-side: empurra filtros (tipo, status, severidade, veículo, datas)
 * para o Supabase. Otimizado para frotas grandes.
 * Busca textual continua no cliente sobre o resultado já reduzido.
 */
export function useOperationalEventsFiltered(filters: OperationalEventsFilters, options: { enabled?: boolean } = {}) {
  const { currentTenant } = useTenant();
  const { user } = useAuth();
  const timeZone = currentTenant?.timezone || APP_TIME_ZONE;
  const fromKey = filters.dateFrom ? datePickerInputValue(filters.dateFrom) : null;
  const toKey = filters.dateTo ? datePickerInputValue(filters.dateTo) : null;
  return useQuery({
    refetchInterval:15000,
    refetchOnWindowFocus:'always',
    refetchOnReconnect:'always',
    queryKey: [
      'operational_events_filtered',
      currentTenant?.id,
      filters.status ?? 'open',
      filters.type ?? 'all',
      filters.severity ?? 'all',
      filters.vehicleId ?? 'all',
      filters.driverId ?? 'all',
      filters.clientId ?? 'all',
      filters.loadId ?? 'all',
      filters.impactMin ?? null,
      filters.impactMax ?? null,
      filters.hasImpact ? 1 : 0,
      filters.search?.trim() ?? '',
      filters.responsibility ?? 'all',
      filters.dateBasis ?? 'created_at',
      fromKey,
      toKey,
      timeZone,
      user?.id,
    ],
    queryFn: async () => {
      if (!currentTenant || !user) return [];
      const pageFilters = operationalEventFilters(filters, timeZone);
      const rows = await readAllOperationalEventPages(
        cursor => callOperationalEventPage({
          _tenant_id: currentTenant.id,
          _filters: pageFilters,
          _limit: 500,
          _cursor: cursor,
        }),
        currentTenant.id,
        user.id,
      );
      return rows as unknown as OperationalEvent[];
    },
    enabled: (options.enabled ?? true) && !!currentTenant && !!user,
  });
}

export function useCreateOperationalEvent() {
  const commands = useOperationalEventCommandTransport();
  const mutation = useMutation({ mutationFn: commands.create });
  return { ...mutation, pendingCommand: commands.pending, recoveryError: commands.recoveryError, recoverAsync: commands.recover };
}

export function useUpdateOperationalEvent() {
  const commands = useOperationalEventCommandTransport();
  const mutation = useMutation({ mutationFn: commands.resolve });
  return { ...mutation, pendingCommand: commands.pending, recoveryError: commands.recoveryError, recoverAsync: commands.recover };
}

const commandInvalidations = ['operational_events', 'operational_events_filtered', 'traceability', 'pod-history'];
const bindingKeys = ['load_id','order_id','vehicle_id','driver_id','client_id','dispatch_trip_id','dispatch_stop_id','fiscal_document_id','proof_of_delivery_id'] as const;

function useOperationalEventCommandTransport() {
  const { currentTenant } = useTenant();
  const { user } = useAuth();
  const qc = useQueryClient();
  const tenant = currentTenant?.id;
  const actor = user?.id;
  const latest = useRef({ tenant, actor });
  latest.current = { tenant, actor };
  const alive = useRef(true);
  const busy = useRef(false);
  const [isPending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    alive.current = true;
    const changed = () => setRevision(value => value + 1);
    window.addEventListener('storage', changed);
    window.addEventListener(OPERATIONAL_EVENT_COMMAND_CHANGED, changed);
    return () => {
      alive.current = false;
      window.removeEventListener('storage', changed);
      window.removeEventListener(OPERATIONAL_EVENT_COMMAND_CHANGED, changed);
    };
  }, []);

  const assertContext = useCallback(() => {
    if (!alive.current || latest.current.tenant !== tenant || latest.current.actor !== actor) {
      throw new Error('A sessão ou empresa mudou. Recupere a ocorrência na sessão original.');
    }
  }, [actor, tenant]);

  const outbox = useMemo(() => createOperationalEventOutbox({
    get storage() { return window.localStorage; },
    uuid: () => crypto.randomUUID(),
    assertContext,
    changed: () => window.dispatchEvent(new Event(OPERATIONAL_EVENT_COMMAND_CHANGED)),
    lock: async (key, work) => {
      if (!navigator.locks) throw new Error('Use um navegador atualizado em conexão segura para alterar ocorrências.');
      return navigator.locks.request(key, work);
    },
    send: (action, payload) => requestWithDeadline(signal => action === 'create'
      ? callOperatorEventRpc('create_operational_event_v1', { _payload: payload as OperationalEventCreateCommand }, signal)
      : callOperatorEventRpc('resolve_operational_event_v1', { _payload: payload as OperationalEventResolveCommand }, signal)),
  }), [assertContext]);

  const recovery = useMemo(() => {
    try { return { revision, pending: tenant && actor ? pendingOperationalEventCommand(window.localStorage, tenant, actor) : null, error: null }; }
    catch (cause) { return { revision, pending: null, error: operationalEventError(cause) }; }
  }, [tenant, actor, revision]);

  const run = useCallback(async <Result extends OperationalEventCommandResult>(work: () => Promise<Result>) => {
    if (!tenant || !actor) throw new Error('Entre com uma sessão válida e selecione a empresa.');
    if (busy.current) throw new Error('Aguarde a solicitação de ocorrência em andamento.');
    assertContext(); busy.current = true; setPending(true);
    try { const result = await work(); assertContext(); return result; }
    catch (cause) { throw new Error(operationalEventError(cause)); }
    finally {
      try { await Promise.all(commandInvalidations.map(key => qc.invalidateQueries({ queryKey: [key] }))); }
      finally { busy.current = false; if (alive.current) setPending(false); }
    }
  }, [actor, assertContext, qc, tenant]);

  const create = useCallback((values: OperationalEventCreate) => run<OperationalEventCreateResult>(async () => {
    if (pendingOperationalEventCommand(window.localStorage, tenant!, actor!)) throw new Error('Há uma ocorrência sem confirmação. Recupere o pedido existente antes de iniciar outro.');
    const bindings = Object.fromEntries(bindingKeys.flatMap(key => values[key] ? [[key, values[key]]] : [])) as OperationalEventBindings;
    let contextResponse;
    try { contextResponse = await requestWithDeadline(signal => callOperatorEventRpc(
      'get_operational_event_create_context', { _tenant_id: tenant!, _bindings: bindings }, signal,
    )); } catch (cause) { throw new Error(operationalEventReadError(cause, 'Não foi possível obter o contexto atualizado. Tente novamente.')); }
    if (contextResponse.error) throw new Error(operationalEventReadError(contextResponse.error, 'Não foi possível obter o contexto atualizado. Tente novamente.'));
    const context = parseOperationalEventCreateContext(contextResponse.data, tenant!, actor!);
    return outbox.submitCreate(tenant!, actor!, {
      expected_revision: context.revision,
      event_type: values.event_type,
      severity: values.severity as 'low'|'medium'|'high'|'critical',
      description: values.description,
      financial_impact_cents: Math.round(Number(values.financial_impact || 0) * 100),
      visible_to_client: values.visible_to_client ?? false,
      client_action_required: values.client_action_required ?? false,
      bindings: context.bindings,
    });
  }), [actor, outbox, run, tenant]);

  const resolve = useCallback((values: OperationalEventUpdate) => run<OperationalEventResolveResult>(async () => {
    if (pendingOperationalEventCommand(window.localStorage, tenant!, actor!)) throw new Error('Há uma ocorrência sem confirmação. Recupere o pedido existente antes de iniciar outro.');
    let contextResponse;
    try { contextResponse = await requestWithDeadline(signal => callOperatorEventRpc(
      'get_operational_event_context', { _tenant_id: tenant!, _event_id: values.id }, signal,
    )); } catch (cause) { throw new Error(operationalEventReadError(cause, 'Não foi possível obter o contexto atualizado. Tente novamente.')); }
    if (contextResponse.error) throw new Error(operationalEventReadError(contextResponse.error, 'Não foi possível obter o contexto atualizado. Tente novamente.'));
    const context = parseOperationalEventResolveContext(contextResponse.data, tenant!, actor!, values.id);
    if (!context.can_resolve) throw new Error('Esta ocorrência já foi resolvida. Atualize a listagem.');
    return outbox.submitResolve(tenant!, actor!, { event_id: values.id, expected_revision: context.revision, resolution: values.resolution });
  }), [actor, outbox, run, tenant]);

  const recover = useCallback(() => run(() => outbox.recover(tenant!, actor!)), [actor, outbox, run, tenant]);
  return { create, resolve, recover, pending: recovery.pending, recoveryError: recovery.error, isPending };
}

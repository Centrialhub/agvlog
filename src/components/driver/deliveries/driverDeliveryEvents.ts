import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle,
  FileText,
  MapPinned,
  Package,
  PackageX,
  Percent,
  UserX,
  RotateCcw,
} from 'lucide-react';
import type { Tables } from '@/integrations/supabase/types';

export type EventCategory = 'finalizador' | 'informativo';

export type EventDef = {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  category: EventCategory;
  finalAction?: 'delivered' | 'partial' | 'refused';
  requiresReceiver?: boolean;
  requiresPhoto?: boolean;
  requiresReceipt?: boolean;
  requiresSignature?: boolean;
  showsItems?: boolean;
  showsDiscount?: boolean;
  showsContact?: boolean;
  needsOperatorReply?: boolean;
  catalogEventId?: string;
  requiresDocument?: boolean;
};

export const DRIVER_DELIVERY_EVENTS: EventDef[] = [
  { key: 'canhoto_pendente', label: 'CANHOTO PENDENTE', icon: FileText, category: 'informativo', requiresDocument: true, needsOperatorReply: true },
  { key: 'solicitar_reentrega', label: 'SOLICITAR REENTREGA', icon: RotateCcw, category: 'informativo', requiresDocument: true, needsOperatorReply: true },
  { key: 'entregue', label: 'ENTREGUE', icon: CheckCircle, category: 'finalizador', finalAction: 'delivered', requiresReceiver: true, requiresReceipt: true },
  { key: 'devolucao_parcial', label: 'DEVOLUÇÃO PARCIAL', icon: PackageX, category: 'finalizador', finalAction: 'partial', requiresReceiver: true, requiresReceipt: true, showsItems: true, needsOperatorReply: true },
  { key: 'devolucao_total', label: 'DEVOLUÇÃO TOTAL', icon: Ban, category: 'finalizador', finalAction: 'refused', showsItems: true, needsOperatorReply: true },
  { key: 'chegada_no_cliente', label: 'CHEGADA NO CLIENTE', icon: MapPinned, category: 'informativo' },
  { key: 'solicitar_desconto', label: 'SOLICITAR DESCONTO', icon: Percent, category: 'informativo', showsDiscount: true, showsContact: true, needsOperatorReply: true },
  { key: 'atualizar_boleto', label: 'ATUALIZAR BOLETO', icon: FileText, category: 'informativo', showsContact: true, needsOperatorReply: true },
  { key: 'avaria', label: 'AVARIA', icon: AlertCircle, category: 'informativo', showsItems: true },
  { key: 'cliente_recusou', label: 'CLIENTE RECUSOU', icon: PackageX, category: 'finalizador', finalAction: 'refused', showsItems: true },
  { key: 'coleta_realizada', label: 'COLETA REALIZADA', icon: Package, category: 'informativo' },
  { key: 'cliente_estava_fora', label: 'CLIENTE ESTAVA FORA', icon: UserX, category: 'finalizador', finalAction: 'refused' },
  { key: 'outros', label: 'OUTROS', icon: AlertTriangle, category: 'informativo' },
];

export function getDriverDeliveryEvent(key: string, additional: EventDef[] = []): EventDef | undefined {
  return [...DRIVER_DELIVERY_EVENTS,...additional].find((event) => event.key === key);
}

export const allowsClosedStopRequest = (key: string) => key === 'solicitar_reentrega';
export const deliverySubmissionEventKey = (event: EventDef) =>
  event.catalogEventId || event.key === 'solicitar_reentrega' || event.key === 'canhoto_pendente' ? 'outros' : event.key;
export function customDriverEvents(rows: Array<{id:string;label:string;enabled:boolean}>):EventDef[]{
 return rows.filter(row=>row.enabled).map(row=>({key:`custom:${row.id}`,label:row.label,icon:AlertCircle,category:'informativo',requiresDocument:true,catalogEventId:row.id}));
}

export type DriverStopClient = Pick<Tables<'clients'>, 'company_name' | 'phone' | 'mobile' | 'email'>;

export type DriverStopDocument = {
  fiscal_documents: Pick<Tables<'fiscal_documents'>, 'invoice_number' | 'reference_number'> & Partial<Pick<Tables<'fiscal_documents'>,'id'|'remitter'|'remitter_cnpj'>> | null;
};

export type DriverStop = Pick<Tables<'dispatch_stops'>,
  | 'id' | 'tenant_id' | 'dispatch_trip_id' | 'client_id' | 'stop_order' | 'status'
  | 'destination' | 'latitude' | 'longitude' | 'notes'
  | 'actual_arrival_at' | 'actual_departure_at' | 'created_at' | 'updated_at'
  | 'delivery_window_end' | 'delivery_window_start' | 'estimated_departure_at'
  | 'planned_arrival_at' | 'risk_level' | 'risk_reason' | 'service_time_minutes'
> & {
  recordedOccurrence?: {label:string;coversAllDocuments:boolean};
  clients: DriverStopClient | null;
  dispatch_stop_documents: DriverStopDocument[];
};

export type StopProduct = {
  requiresDetail?: boolean;
  invoiceNumber?: string;
  id: string;
  fiscalDocumentId?: string;
  attemptId?: string | null;
  isHistorical?: boolean;
  sku: string;
  name: string;
  qty: number;
  unit: string;
  price: number;
  documentStatus: string | null;
};

export type DeliveryEventSelection = { stop: DriverStop; eventKey: string; entryMode?: 'all_delivered' | 'event' };

export function getStopOrderNumber(stop: DriverStop): string | null {
  const fiscalDocument = stop.dispatch_stop_documents
    ?.map((link) => link.fiscal_documents)
    .find(Boolean);
  const candidates = [fiscalDocument?.invoice_number, fiscalDocument?.reference_number];
  for (const candidate of candidates) {
    if (candidate) return String(candidate);
  }
  if (stop.notes) {
    const match = String(stop.notes).match(/\d{4,}/);
    if (match) return match[0];
  }
  return null;
}

import { useMemo, useState } from 'react';
import { isStopTerminal } from '@/lib/status/stopStatus';
import { getStopOrderNumber, type DriverStop } from '@/components/driver/deliveries/driverDeliveryEvents';
import type { DeliveryStopTab } from '@/components/driver/deliveries/DriverDeliveryStopList';

export function useDriverDeliveryStopsView(stops: DriverStop[], _pendingStopIds: Set<string>) {
  const [tab, setTab] = useState<DeliveryStopTab>('em_rota');
  const [search, setSearch] = useState('');

  const { enRouteStops, completedStops, occurrenceStops } = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matchesSearch = (stop: DriverStop) => {
      if (!query) return true;
      const name = (stop.clients?.company_name || stop.destination || '').toLowerCase();
      const order = (getStopOrderNumber(stop) || '').toLowerCase();
      const notes = (stop.notes || '').toLowerCase();
      const invoices=stop.dispatch_stop_documents?.some(link=>[link.fiscal_documents?.invoice_number,link.fiscal_documents?.reference_number]
        .some(value=>String(value??'').toLowerCase().includes(query)));
      return name.includes(query) || order.includes(query) || notes.includes(query) || invoices;
    };
    const completed = (stop: DriverStop) => isStopTerminal(stop.status)
      || stop.status === 'completed'
      || stop.status === 'delivered';
    return {
      enRouteStops: stops.filter((stop) => !completed(stop) && !stop.recordedOccurrence?.coversAllDocuments && matchesSearch(stop)),
      occurrenceStops: stops.filter((stop) => !completed(stop) && stop.recordedOccurrence?.coversAllDocuments && matchesSearch(stop)),
      completedStops: stops.filter((stop) => completed(stop) && matchesSearch(stop)),
    };
  }, [search, stops]);
  const filteredStops = tab === 'em_rota' ? enRouteStops : tab==='ocorrencias'?occurrenceStops:completedStops;

  const confirmedCount=stops.filter(stop=>isStopTerminal(stop.status)||stop.status==='completed').length;
  return { tab, setTab, search, setSearch, filteredStops, completedStops, confirmedCount, enRouteCount: enRouteStops.length,occurrenceCount:occurrenceStops.length };
}

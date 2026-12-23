import type { DeliveryReceiptFilters } from './deliveryReceiptOperations';

export function receiptDeepLinkFilters(search: string): DeliveryReceiptFilters {
  const params = new URLSearchParams(search);
  const number = params.get('nf')?.trim() || '';
  const load = params.get('load_id') || '';
  return {
    ...(/^\d{1,20}$/.test(number) ? { search: number } : {}),
    ...(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(load) ? { load_id: load } : {}),
  };
}

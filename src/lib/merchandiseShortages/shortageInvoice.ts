import type { Json } from '@/integrations/supabase/types';
import type { ShortageItemInput } from './shortageCalculator';

export interface ShortageInvoiceProduct {
  index: number;
  code: string;
  description: string;
  quantity: number;
  unit: string;
  unitCost: number;
}
export type ShortageDraftItem = ShortageItemInput & { invoiceIndex?: number; invoiceQuantity?: number };

export function invoiceShortageQuantity(text: string): number | null {
  const value = text.trim();
  if (!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) return null;
  const quantity = Number(value.replace(',', '.'));
  return Number.isFinite(quantity) ? quantity : null;
}

/** Only the structured XML product snapshot supplies quantities and prices.
 * A free-text summary is not a product catalogue or a source of fiscal volumes. */
export function shortageInvoiceProducts(meta: Json): ShortageInvoiceProduct[] {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return [];
  const source = meta.invoice_products;
  if (!source || typeof source !== 'object' || Array.isArray(source) || source.version !== 1
    || !Array.isArray(source.items) || source.items.length > 1000) return [];
  return source.items.flatMap((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.description !== 'string'
      || !item.description.trim() || typeof item.quantity !== 'number' || !Number.isFinite(item.quantity)
      || item.quantity <= 0 || item.quantity > 1e12 || typeof item.total !== 'number'
      || !Number.isFinite(item.total) || item.total < 0 || item.total > 1e15) return [];
    return [{ index, code: typeof item.code === 'string' ? item.code : '', description: item.description.trim(),
      quantity: item.quantity, unit: typeof item.unit === 'string' ? item.unit : '', unitCost: item.total / item.quantity }];
  });
}

export function selectShortageProduct(items: ShortageDraftItem[], product: ShortageInvoiceProduct, checked: boolean): ShortageDraftItem[] {
  if (!checked) return items.filter(item => item.invoiceIndex !== product.index);
  if (items.some(item => item.invoiceIndex === product.index)) return items;
  return [...items.filter(item => item.product_description.trim() || item.quantity_text?.trim()), {
    invoiceIndex: product.index, invoiceQuantity: product.quantity, product_code: product.code,
    product_description: product.description, unit: product.unit, unit_cost: product.unitCost,
    quantity: null, quantity_text: '', total_amount: 0,
  }];
}

export function shortagePayloadItems(items: ShortageDraftItem[]): ShortageItemInput[] {
  return items.map(({ invoiceIndex: _index, invoiceQuantity: _quantity, ...item }) => item);
}

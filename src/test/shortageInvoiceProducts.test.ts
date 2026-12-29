import { expect, it } from 'vitest';
import { shortageInvoiceProducts, selectShortageProduct, shortagePayloadItems, invoiceShortageQuantity } from '@/lib/merchandiseShortages/shortageInvoice';
import { computeItemTotal, validateCase } from '@/lib/merchandiseShortages/shortageCalculator';

it('selects only the affected XML line, preserves its commercial unit/price and requires a missing quantity', () => {
  const products = shortageInvoiceProducts({ invoice_products: { version: 1, items: [
    { code: 'A', description: 'Farinha', quantity: 10, unit: 'FD', total: 310.8 },
    { code: 'B', description: 'Outro produto', quantity: 2, unit: 'CX', total: 100 },
  ] } });
  let selected = selectShortageProduct([], products[0], true);
  expect(selected).toHaveLength(1);
  expect(selected[0]).toMatchObject({ product_code: 'A', unit: 'FD', unit_cost: 31.080000000000002, quantity: null, total_amount: 0 });
  expect(validateCase({ occurrence_date: '2026-12-29', invoice_number: '123', items: selected }).some(e => e.field.endsWith('.quantity'))).toBe(true);
  expect(selectShortageProduct(selected, products[0], true)).toHaveLength(1);
  selected = selected.map(item => ({ ...item, quantity_text: '2', quantity: 2 }));
  selected[0].total_amount = computeItemTotal(selected[0]);
  expect(shortagePayloadItems(selected)).toEqual([{ product_code: 'A', product_description: 'Farinha', quantity_text: '2', quantity: 2, unit: 'FD', unit_cost: products[0].unitCost, total_amount: 62.16 }]);
  expect(selectShortageProduct(selected, products[0], false)).toEqual([]);
});

it('does not manufacture product lines from summaries or malformed/future snapshots', () => {
  expect(shortageInvoiceProducts({ product_summary: 'Produto A, Produto B' })).toEqual([]);
  expect(shortageInvoiceProducts({ invoice_products: { version: 2, items: [] } })).toEqual([]);
  expect(shortageInvoiceProducts({ invoice_products: { version: 1, items: [
    { description: 'Sem quantidade', total: 1 }, { description: 'Sem custo', quantity: 1 },
    { description: 'Quantidade textual', quantity: '10', total: 10 },
  ] } })).toEqual([]);
});

it('accepts a decimal shortage in the invoice unit without silently converting packages or changing units', () => {
  expect(invoiceShortageQuantity('2,5')).toBe(2.5);
  expect(invoiceShortageQuantity('0.5')).toBe(0.5);
  expect(invoiceShortageQuantity('1 CX com 6')).toBeNull();
  expect(invoiceShortageQuantity('2 UN')).toBeNull();
  expect(invoiceShortageQuantity('2abc')).toBeNull();
});

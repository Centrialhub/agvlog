import { expect, it } from 'vitest';
import { deliveryToday, formatDeliveryDate, isValidDeliveryDate } from '@/lib/driver/deliveryDate';

it('uses the operation calendar day across UTC midnight', () => {
  expect(deliveryToday(new Date('2026-12-05T01:00:00Z'))).toBe('2026-12-04');
  expect(deliveryToday(new Date('2026-12-05T03:00:00Z'))).toBe('2026-12-05');
});
it('accepts earlier delivery days and rejects future or invalid calendar days', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  expect(isValidDeliveryDate('2026-12-01', now)).toBe(true);
  expect(isValidDeliveryDate('2026-12-05', now)).toBe(true);
  for (const value of ['2026-12-06', '2026-02-30', '', '05/12/2026']) expect(isValidDeliveryDate(value, now)).toBe(false);
  expect(formatDeliveryDate('2026-12-01')).toBe('01/12/2026');
});

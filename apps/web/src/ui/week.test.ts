import { expect, test } from 'vitest';
import { deliveryLine, formatWeekday } from './week';

const delivery = { item: 'Pump seal kit', shortName: 'seal kit', source: 'x', required: '2027-05-17', expected: null, received: null };

test('a delivery line gives the dates and the gap, and never turns a missing date into zero', () => {
  expect(deliveryLine({ ...delivery, expected: '2027-05-21' })).toBe('needed May 17, expected May 21, 4 days late');
  expect(deliveryLine({ ...delivery, expected: '2027-05-17', received: '2027-05-16' })).toBe('needed May 17, received May 16, 1 day early');
  expect(deliveryLine({ ...delivery, received: '2027-05-17' })).toBe('needed May 17, received May 17, on time');
  expect(deliveryLine(delivery)).toBe('needed May 17, no expected date');
});

test('a weekday is read from the date alone, whatever the time zone', () => {
  expect(formatWeekday('2027-05-18')).toBe('Tuesday, May 18');
});

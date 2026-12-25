import { DELIVERIES } from '../data/seed';
import type { Delivery } from '../data/types';

/** The simulated edit to PO-318 that the "evidence changed" step applies. Not a seed record. */
export const CHANGED_PO = 'PO-318';
const CHANGED_EXPECTED = '2027-05-26';

const AFTER_CHANGE: readonly Delivery[] = DELIVERIES.map((d) =>
  d.poNumber === CHANGED_PO ? { ...d, expected: CHANGED_EXPECTED, version: 2 } : d,
);

/** The Deliveries sheet as it stands, with or without the simulated edit. */
export const currentDeliveries = (dateChanged: boolean) => (dateChanged ? AFTER_CHANGE : DELIVERIES);

export function findDelivery(poNumber: string, dateChanged: boolean): Delivery {
  const delivery = currentDeliveries(dateChanged).find((d) => d.poNumber === poNumber);
  if (!delivery) throw new Error(`Unknown purchase order ${poNumber}`);
  return delivery;
}

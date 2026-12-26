import { describe, expect, it } from 'vitest';
import { ORDERS, TODAY } from '../data/seed';
import { factsOf } from '../domain/brief';
import { findingFor, findOrder } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import { trackOf } from './track';

const track = (id: string, changed = false) => {
  const order = findOrder(id);
  if (!order) throw new Error(id);
  return trackOf(factsOf(findingFor(order, currentDeliveries(changed))), TODAY);
};
const at = (id: string, changed = false) => track(id, changed)?.points.map((p) => [p.names.join(', '), Math.round(p.at)]);

describe('trackOf', () => {
  it('puts the dates of WO-1042 on a linear scale and marks the days late', () => {
    expect(at('WO-1042')).toEqual([['Needed', 0], ['Today', 25], ['Work planned', 50], ['Expected', 100]]);
    expect(track('WO-1042')?.gap).toEqual({ from: 0, to: 100, mark: 'late' });
    expect(track('WO-1042')?.text).toBe('Needed May 17. Today May 18. Work planned May 19. Expected May 21. Four days late.');
  });

  it('follows the simulated change', () => {
    expect(at('WO-1042', true)).toEqual([['Needed', 0], ['Today', 11], ['Work planned', 22], ['Expected', 100]]);
    expect(track('WO-1042', true)?.text).toContain('Expected May 26. Nine days late.');
  });

  it('keeps an unknown date off the scale', () => {
    expect(at('WO-1044')).toEqual([['Today', 0], ['Needed', 23], ['Work planned', 70], ['Expected', 100]]);
    expect(track('WO-1044')?.gap).toBeNull();
    expect(track('WO-1044')?.points.at(-1)).toMatchObject({ date: null, mark: 'unknown' });
    expect(track('WO-1044')?.text).toBe('Today May 18. Needed May 19. Work planned May 21. No expected date.');
  });

  it('merges dates that fall on the same day', () => {
    expect(at('WO-1046')).toEqual([['Today', 0], ['Needed, Expected', 67], ['Work planned', 100]]);
    expect(at('WO-1047')).toEqual([['Needed', 0], ['Received', 33], ['Today, Work planned', 100]]);
    expect(track('WO-1047')?.text).toBe('Needed May 12. Received May 14. Today and work planned May 18. Two days late.');
  });

  it('marks an early receipt as early, and one on the day as neither', () => {
    expect(track('WO-1040')?.gap?.mark).toBe('early');
    expect(track('WO-1040')?.text).toContain('One day early.');
    expect(track('WO-1043')?.gap).toBeNull();
  });

  it('draws nothing for an order without a delivery', () => {
    for (const { id, poNumber } of ORDERS) expect(track(id) === null, id).toBe(poNumber === null);
  });
});

import { describe, expect, it } from 'vitest';
import { ASSETS, DELIVERIES, DOCUMENTS, ORDERS } from '../data/seed';
import { dayCount, daysBetween, formatDate } from './dates';
import { currentRevision, resolveSource, sourceLabel } from './evidence';
import { ALL_FINDINGS, findingFor, findOrder, followUpRule } from './findings';

const finding = (id: string) => {
  const order = findOrder(id);
  if (!order) throw new Error(id);
  return findingFor(order);
};

describe('dates', () => {
  it('counts calendar days across a clock change', () => {
    expect(daysBetween('2027-05-17', '2027-05-21')).toBe(4);
    expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2);
    expect(daysBetween('2027-05-14', '2027-05-13')).toBe(-1);
  });
  it('writes months and small numbers as words', () => {
    expect(formatDate('2027-05-21')).toBe('May 21');
    expect(dayCount(1)).toBe('one day');
    expect(dayCount(4)).toBe('four days');
  });
});

describe('seed records', () => {
  it('link to records that exist, in the same zone', () => {
    for (const order of ORDERS) {
      if (order.poNumber) expect(DELIVERIES.some((d) => d.poNumber === order.poNumber)).toBe(true);
      if (order.documentId) expect(DOCUMENTS.some((d) => d.documentId === order.documentId)).toBe(true);
      if (order.equipmentTag) expect(ASSETS.find((a) => a.tag === order.equipmentTag)?.zone).toBe(order.zone);
    }
  });
  it('have unique keys', () => {
    for (const keys of [ORDERS.map((o) => o.id), DELIVERIES.map((d) => d.poNumber), ASSETS.map((a) => a.tag)]) {
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});

describe('WO-1042', () => {
  const f = finding('WO-1042');
  const text = f.claims.map((c) => c.text).join(' ');

  it('separates the required and expected dates', () => {
    expect(f.kind).toBe('late_forecast');
    expect(f.forecastVariance).toBe(4);
    expect(f.actualVariance).toBeNull();
    expect(text).toContain('WO-1042 is waiting for the seal kit.');
    expect(text).toContain(
      'PO-318 shows May 21 as the expected delivery date, four days after the May 17 requirement. No receipt is recorded.',
    );
  });
  it('cites the exact row and clause', () => {
    const keys = f.claims.flatMap((c) => c.sources);
    expect(keys).toContain('PO-318@v1:Deliveries:8');
    expect(keys).toContain('RC-07@3:p2:c4');
    expect(sourceLabel(resolveSource('RC-07@3:p2:c4'))).toBe('RC-07 revision 3, page 2, clause 4');
  });
  it('reports the missing tag without suggesting one', () => {
    expect(f.order.equipmentTag).toBeNull();
    expect(text).toContain('WO-1042 has no equipment tag');
    expect(JSON.stringify(f)).not.toMatch(/P-20\d/);
  });
});

describe('other orders', () => {
  it.each([
    ['WO-1043', 'received', null, 0],
    ['WO-1044', 'no_expected_date', null, null],
    ['WO-1045', 'document_review', null, null],
    ['WO-1046', 'on_forecast', 0, null],
    ['WO-1047', 'received_late', null, 2],
  ])('%s is %s', (id, kind, forecast, actual) => {
    const f = finding(id);
    expect([f.kind, f.forecastVariance, f.actualVariance]).toEqual([kind, forecast, actual]);
  });
  it('gives every claim a source that resolves', () => {
    for (const f of ALL_FINDINGS) {
      expect(f.claims.length).toBeGreaterThan(0);
      for (const claim of f.claims) {
        expect(claim.sources.length).toBeGreaterThan(0);
        for (const key of claim.sources) expect(resolveSource(key).key).toBe(key);
      }
    }
  });
});

describe('document revisions', () => {
  it('uses the latest approved revision in effect', () => {
    expect(currentRevision('RC-07', '2027-05-18')?.revision).toBe(3);
    expect(currentRevision('RC-07', '2027-04-30')?.revision).toBe(2);
    expect(followUpRule().text).toContain('equipment tag');
  });
  it('never treats a draft as current', () => {
    expect(currentRevision('IC-12', '2027-05-18')).toBeNull();
  });
});

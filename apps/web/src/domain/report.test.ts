import { describe, expect, it } from 'vitest';
import { GROUP_LABEL } from '../ui/labels';
import { weekOf } from './dates';
import { csvCell, GROUPS, reportCsv, WEEK, weeklyReport } from './report';
import { initialState, reduce, type Action } from './workflow';

const orderId = 'WO-1042';
const submitted = (
  [{ type: 'start', orderId }, { type: 'confirm_tag', orderId, tag: 'P-204' }, { type: 'submit', orderId }] satisfies Action[]
).reduce(reduce, initialState());
const ids = (state = initialState()) => {
  const report = weeklyReport(state);
  return GROUPS.map((g) => report[g].map((r) => r.order.id));
};

describe('weekly report', () => {
  it('covers Monday May 17 to Sunday May 23', () => {
    expect(WEEK).toEqual({ start: '2027-05-17', end: '2027-05-23' });
    expect(weekOf('2027-05-17')).toEqual(WEEK);
    expect(weekOf('2027-05-23')).toEqual(WEEK);
    expect(weekOf('2027-05-24').start).toBe('2027-05-24');
  });
  it('lists the matching records in each group', () => {
    expect(ids()).toEqual([['WO-1043'], ['WO-1042'], ['WO-1044'], ['WO-1045', 'WO-1048']]);
  });
  it('adds a submitted follow-up to the review group', () => {
    expect(ids(submitted)[3]).toEqual(['WO-1042', 'WO-1045', 'WO-1048']);
  });
  it('uses the changed delivery date', () => {
    const [late] = weeklyReport(reduce(submitted, { type: 'change_date' })).late;
    expect([late?.variance, late?.detail, late?.source]).toEqual([9, 'Delivery expected nine days late', 'PO-318@v2:Deliveries:8']);
  });
  it('keeps an unknown variance unknown', () => {
    expect(weeklyReport(initialState()).no_date[0]?.variance).toBeNull();
  });
});

describe('CSV export', () => {
  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '  =1', '＝1'])('stores %j as text', (value) => {
    expect(csvCell(value)).toBe(`"'${value}"`);
  });
  it('escapes quotes and leaves ordinary text alone', () => {
    expect(csvCell('6" pipe, blue')).toBe('"6"" pipe, blue"');
    expect(csvCell('WO-1042')).toBe('"WO-1042"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell(0)).toBe('"0"');
  });
  it('writes one line for each record, and says when a date is unknown', () => {
    const report = weeklyReport(initialState());
    const lines = reportCsv(GROUPS.flatMap((g) => report[g]), GROUP_LABEL).trimEnd().split('\r\n');
    expect(lines).toHaveLength(6);
    expect(lines[2]).toBe(
      '"Forecast late","WO-1042","Replace pump seal","PO-318","Pump seal kit","2027-05-17","2027-05-21","not received","4","Delivery expected four days late","PO-318@v1:Deliveries:8"',
    );
    expect(lines[3]).toContain('"unknown","not received","unknown"');
  });
});

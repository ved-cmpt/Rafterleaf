import { describe, expect, it } from 'vitest';
import { briefFor, factsOf, needsPerson, revisionFacts, revisionRows, startHere } from './brief';
import { CASES } from './cases';
import { resolveSource } from './evidence';
import { allFindings, findingFor, findOrder, needsAttention } from './findings';
import { currentDeliveries } from './records';

const facts = (id: string, tag: string | null = null, changed = false) => {
  const order = findOrder(id);
  if (!order) throw new Error(id);
  return factsOf(findingFor(order, currentDeliveries(changed)), tag);
};
const brief = (id: string, tag: string | null = null, changed = false) => briefFor(facts(id, tag, changed), 'Status');

describe('briefFor', () => {
  it('states the late delivery and the missing tag of WO-1042', () => {
    const { headline, status, rows } = brief('WO-1042');
    expect(status).toBe('needs_input');
    expect(headline).toBe('The pump seal kit is expected four days late, and the equipment tag is missing.');
    expect(rows.map((r) => r.title)).toEqual([
      'Expected May 21, needed May 17',
      'No equipment tag on the order',
      '“Zone B pump seal kit still pending.”',
      'A follow-up must name the PO and the tag',
    ]);
    expect(rows[1]?.detail).toBe('Zone B has two pumps');
  });

  it('never says the tag is missing once the status is answered', () => {
    const { headline, status, rows } = brief('WO-1042', 'P-204');
    expect(status).toBe('answered');
    expect(headline).toBe('The pump seal kit is expected four days late. Equipment tag P-204 is confirmed.');
    expect(JSON.stringify(rows)).not.toMatch(/missing|No equipment tag/);
    expect(rows[1]?.sources).toEqual(['P-204@v1:Assets:5', 'WO-1042@v1:Orders:5']);
  });

  it('follows the simulated date change', () => {
    expect(brief('WO-1042', null, true).headline).toContain('nine days late');
    expect(brief('WO-1042', null, true).rows[0]?.sources).toEqual(['PO-318@v2:Deliveries:8']);
  });

  it('agrees with the guided cases on question and status', () => {
    for (const c of CASES.filter((g) => g.orderId)) {
      const { question, status } = brief(c.orderId ?? '');
      expect({ question, status }).toEqual({ question: c.question, status: c.status });
    }
  });

  it('quotes field notes in full and gives every row a real source', () => {
    for (const finding of allFindings()) {
      const f = factsOf(finding);
      const { rows } = briefFor(f, 'Status');
      for (const row of rows) for (const key of row.sources) expect(() => resolveSource(key)).not.toThrow();
      const quoted = rows.filter((r) => r.kind === 'note').map((r) => `${r.title} ${r.detail}`.replaceAll(/[“”]/g, ''));
      f.notes.forEach((note, i) => expect(quoted[i]).toContain(note.text));
    }
  });
});

describe('startHere', () => {
  it('lists exactly the findings that need attention, most urgent first', () => {
    const all = allFindings();
    const items = startHere(all.map((f) => factsOf(f)));
    expect(items.map((i) => i.orderId)).toEqual(['WO-1042', 'WO-1048', 'WO-1044', 'WO-1045']);
    expect(items).toHaveLength(all.filter((f) => needsAttention(f.kind)).length);
    expect(items[0]?.title).toBe('Pump seal kit is expected 4 days late');
  });

  it('uses the same rule for attention as the findings', () => {
    for (const { kind } of allFindings()) expect(needsPerson(kind)).toBe(needsAttention(kind));
  });
});

it('says which revision of the receiving procedure is used', () => {
  expect(revisionRows(revisionFacts('RC-07', 4)).map((r) => r.title)).toEqual([
    'Revision 3 is in use since May 1',
    'Revision 2 is not used, replaced on May 1',
  ]);
});

import { describe, expect, it } from 'vitest';
import { CASES, type GuidedCase } from './cases';
import { resolveSource } from './evidence';

const find = (id: GuidedCase['id']) => {
  const match = CASES.find((c) => c.id === id);
  if (!match) throw new Error(id);
  return match;
};
const words = (c: GuidedCase) => [c.headline, ...c.claims.map((x) => x.text), ...c.limits].join(' ');

describe('guided cases', () => {
  it('have the agreed questions and statuses', () => {
    expect(CASES.map((c) => [c.id, c.question, c.status])).toEqual([
      ['delivery-1042', 'What is holding up WO-1042?', 'needs_input'],
      ['revision-rc07', 'What must a delivery follow-up include?', 'answered'],
      ['conflict-1048', 'Where should the spare seal kits for WO-1048 be stored?', 'conflict'],
      ['no-date-1044', 'When will the valve actuator for WO-1044 arrive?', 'insufficient_evidence'],
    ]);
  });
  it('cite sources that resolve', () => {
    for (const c of CASES) {
      expect(c.claims.length).toBeGreaterThan(0);
      for (const key of [...c.claims.flatMap((x) => x.sources), ...c.readings.map((r) => r.key)]) {
        expect(resolveSource(key).key).toBe(key);
      }
    }
  });
  it('answer from RC-07 revision 3 and say why revision 2 is not used', () => {
    const [current, previous] = find('revision-rc07').readings;
    expect([current?.key, current?.verdict]).toEqual(['RC-07@3:p2:c4', 'In use']);
    expect([previous?.key, previous?.verdict]).toEqual(['RC-07@2:p2:c4', 'Not used']);
    expect(previous?.reason).toContain('revision 3 has replaced it');
  });
  it('show both ST-09 instructions without picking one', () => {
    const c = find('conflict-1048');
    expect(c.readings.map((r) => [r.key, r.verdict])).toEqual([
      ['ST-09@1:p1:c2', 'In effect'],
      ['ST-09@2:p1:c2', 'In effect'],
    ]);
    expect(c.limits.join(' ')).toContain('A person has to decide');
  });
  it('give no arrival date for WO-1044, only the required date and the note date', () => {
    const c = find('no-date-1044');
    expect(new Set(words(c).match(/May \d+/g))).toEqual(new Set(['May 19', 'May 17']));
    expect(words(c)).toContain('PO-319 is required by May 19, but it has no expected delivery date and no receipt.');
    expect(words(c)).toContain('unknown, not zero');
  });
});

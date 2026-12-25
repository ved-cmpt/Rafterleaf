import { describe, expect, it } from 'vitest';
import { initialState, missingFields, reduce, type Action, type DemoState } from './workflow';

const orderId = 'WO-1042';
const run = (actions: Action[], from: DemoState = initialState()) => actions.reduce(reduce, from);
const followUp = (s: DemoState) => {
  const f = s.followUps[orderId];
  if (!f) throw new Error('no follow-up');
  return f;
};

const submitted: Action[] = [
  { type: 'start', orderId },
  { type: 'confirm_tag', orderId, tag: 'P-204' },
  { type: 'submit', orderId },
];
const asJo: Action = { type: 'switch_role', role: 'supervisor' };
const asAlex: Action = { type: 'switch_role', role: 'coordinator' };

describe('preparing a follow-up', () => {
  it('leaves the missing tag empty and blocks submission', () => {
    const s = run([{ type: 'start', orderId }]);
    expect(followUp(s).state).toBe('needs_input');
    expect(missingFields(followUp(s))).toEqual(['Equipment tag']);
    const refused = reduce(s, { type: 'submit', orderId });
    expect(refused.error).toContain('Equipment tag');
    expect(refused.followUps).toEqual(s.followUps);
    expect(refused.history).toEqual(s.history);
  });
  it.each(['V-307', 'P-999'])('rejects tag %s, which is not in the zone', (tag) => {
    const s = run([{ type: 'start', orderId }, { type: 'confirm_tag', orderId, tag }]);
    expect(s.error).toContain('zone B');
    expect(followUp(s).equipmentTag).toBeNull();
  });
  it('blocks an empty request', () => {
    const s = run([...submitted.slice(0, 2), { type: 'edit_request', orderId, request: '  ' }, { type: 'submit', orderId }]);
    expect(s.error).toContain('Request');
  });
  it('freezes submitted content', () => {
    const s = run([...submitted, { type: 'edit_request', orderId, request: 'changed' }]);
    expect(s.error).toContain('cannot be edited');
    expect(followUp(s).versions[0]?.request).toContain('PO-318');
  });
  it('is refused where no delivery is outstanding', () => {
    expect(run([{ type: 'start', orderId: 'WO-1043' }]).error).toContain('does not need');
  });
  it('uses the recorded tag when the order has one', () => {
    const s = run([{ type: 'start', orderId: 'WO-1044' }, { type: 'submit', orderId: 'WO-1044' }]);
    expect(s.followUps['WO-1044']?.versions[0]?.equipmentTag).toBe('V-307');
  });
});

describe('deciding', () => {
  it('does not let the coordinator approve', () => {
    const s = run([...submitted, { type: 'approve', orderId, version: 1 }]);
    expect(s.error).toContain('Only a supervisor');
    expect(followUp(s).state).toBe('submitted');
  });
  it('does not let an author approve their own version', () => {
    const s = run([...submitted, asJo]);
    const f = followUp(s);
    const own = { ...f, versions: f.versions.map((v) => ({ ...v, submittedBy: 'cy-jo' })) };
    const refused = reduce({ ...s, followUps: { [orderId]: own } }, { type: 'approve', orderId, version: 1 });
    expect(refused.error).toContain('your own');
  });
  it('records one follow-up, even when approved twice', () => {
    const once = run([...submitted, asJo, { type: 'approve', orderId, version: 1 }]);
    const twice = reduce(once, { type: 'approve', orderId, version: 1 });
    expect(followUp(once).recordId).toBe('FU-1042');
    expect(twice.error).not.toBeNull();
    expect(twice.history).toEqual(once.history);
    expect(followUp(twice).decisions).toHaveLength(1);
  });
  it('needs a reason to return', () => {
    const s = run([...submitted, asJo, { type: 'return', orderId, version: 1, reason: ' ' }]);
    expect(s.error).toContain('reason');
    expect(followUp(s).state).toBe('submitted');
  });
  it('keeps version 1 and refuses a stale decision after a revision', () => {
    const s = run([
      ...submitted,
      asJo,
      { type: 'return', orderId, version: 1, reason: 'Ask for the carrier too.' },
      asAlex,
      { type: 'revise', orderId },
      { type: 'edit_request', orderId, request: 'Confirm the date and the carrier.' },
      { type: 'submit', orderId },
      asJo,
    ]);
    expect(followUp(s).versions.map((v) => v.number)).toEqual([1, 2]);
    expect(reduce(s, { type: 'approve', orderId, version: 1 }).error).toContain('newer version');
    expect(followUp(reduce(s, { type: 'approve', orderId, version: 2 })).state).toBe('approved');
  });
});

describe('history and reset', () => {
  it('is identical on every run and stamped from the fixed clock', () => {
    const a = run(submitted);
    expect(a).toEqual(run(submitted));
    expect(a.history.map((e) => e.at)).toEqual([
      '2027-05-18T15:00:00.000Z',
      '2027-05-18T15:01:00.000Z',
      '2027-05-18T15:02:00.000Z',
      '2027-05-18T15:03:00.000Z',
    ]);
  });
  it('resets to the starting state', () => {
    expect({ ...run([...submitted, asJo, { type: 'reset' }]), notice: null }).toEqual(initialState());
  });
});

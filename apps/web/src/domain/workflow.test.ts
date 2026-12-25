import { describe, expect, it } from 'vitest';
import { initialState, missingFields, recordChanges, reduce, saveOnce, type Action, type DemoState } from './workflow';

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

describe('evidence that changes after submission', () => {
  const change: Action = { type: 'change_date' };
  const approve: Action = { type: 'approve', orderId, version: 1 };
  const refused = run([...submitted, change, asJo, approve]);

  it('can only be simulated once, while PO-318 is waiting for review', () => {
    expect(reduce(initialState(), change).error).toContain('Submit a follow-up on PO-318');
    const once = run([...submitted, change]);
    expect(reduce(once, change)).toEqual({ ...once, error: expect.any(String), notice: null });
  });
  it('refuses the approval, records why and saves nothing', () => {
    const f = followUp(refused);
    expect([f.state, f.recordId, f.decisions]).toEqual(['outdated', null, []]);
    expect(refused.saved).toEqual([]);
    expect(refused.history.at(-1)).toMatchObject({
      actor: 'Jo',
      action: 'Could not approve version 1',
      detail: 'PO-318 expected date changed from May 21 to May 26 after it was submitted',
    });
    expect(reduce(refused, approve).error).toContain('no submitted follow-up');
  });
  it('shows the old and new values against the locked version', () => {
    const [version] = followUp(refused).versions;
    if (!version) throw new Error('no version');
    expect(recordChanges(version, false)).toEqual([]);
    expect(recordChanges(version, true)).toEqual([{ label: 'Expected', was: 'May 21', now: 'May 26' }]);
    expect(version.sources).toContain('PO-318@v1:Deliveries:8');
  });
  it('lets the coordinator prepare a version from the new row, which can be approved', () => {
    const s = run([asAlex, { type: 'revise', orderId }, { type: 'submit', orderId }], refused);
    const second = followUp(s).versions[1];
    expect(second?.issue).toBe('Delivery expected nine days late');
    expect(second?.request).toContain('May 26');
    expect(second?.sources).toContain('PO-318@v2:Deliveries:8');
    expect(followUp(s).versions[0]?.request).toContain('May 21');
    expect(followUp(run([asJo, { type: 'approve', orderId, version: 2 }], s)).state).toBe('approved');
  });
  it('keeps a request the coordinator wrote', () => {
    const s = run([
      { type: 'start', orderId },
      { type: 'confirm_tag', orderId, tag: 'P-204' },
      { type: 'edit_request', orderId, request: 'My own words.' },
      { type: 'submit', orderId },
      change, asJo, approve, asAlex,
      { type: 'revise', orderId },
    ]);
    expect(followUp(s).request).toBe('My own words.');
  });
});

describe('a save whose reply is lost', () => {
  const lost = run([...submitted, asJo, { type: 'approve', orderId, version: 1, loseReply: true }]);

  it('has saved the follow-up, but does not claim to know that', () => {
    expect(lost.saved).toEqual([{ id: 'FU-1042', orderId, version: 1 }]);
    expect(followUp(lost)).toMatchObject({ state: 'unconfirmed', recordId: null, attempts: 1 });
    expect(lost.history.at(-1)?.detail).toContain('Attempt 1: no reply');
  });
  it('finds the saved follow-up on a retry instead of creating a second', () => {
    const retried = reduce(lost, { type: 'retry', orderId });
    expect(retried.saved).toEqual(lost.saved);
    expect(followUp(retried)).toMatchObject({ state: 'approved', recordId: 'FU-1042', attempts: 2 });
    expect(retried.history.at(-1)?.detail).toBe(
      'Attempt 2: found FU-1042 already saved, so no second follow-up was created',
    );
    const again = reduce(retried, { type: 'retry', orderId });
    expect(again.error).not.toBeNull();
    expect(again.saved).toHaveLength(1);
  });
  it('cannot be retried by the coordinator', () => {
    expect(run([asAlex, { type: 'retry', orderId }], lost).error).toContain('Only a supervisor');
  });
  it('creates the follow-up if the first save never landed', () => {
    const retried = reduce({ ...lost, saved: [] }, { type: 'retry', orderId });
    expect(retried.saved).toHaveLength(1);
    expect(retried.history.at(-1)?.detail).toContain('recorded');
  });
  it('saves once for each work order', () => {
    const first = saveOnce([], orderId, 1);
    expect(saveOnce(first.saved, orderId, 1)).toEqual({ ...first, created: false });
    expect(saveOnce(first.saved, 'WO-1044', 1).saved).toHaveLength(2);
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
    const busy = run([...submitted, { type: 'change_date' }, asJo, { type: 'approve', orderId, version: 1 }]);
    const lost = run([...submitted, asJo, { type: 'approve', orderId, version: 1, loseReply: true }]);
    for (const s of [busy, lost]) expect({ ...reduce(s, { type: 'reset' }), notice: null }).toEqual(initialState());
  });
});

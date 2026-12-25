import { ASSETS, CLOCK_START, DELIVERIES, ORDERS, PEOPLE } from '../data/seed';
import type { Delivery } from '../data/types';
import { assetKey, deliveryKey, orderKey, sourceLabel, resolveSource, type SourceKey } from './evidence';
import { findingFor, findOrder, followUpRule } from './findings';
import { formatDate } from './dates';
import { CHANGED_PO, currentDeliveries, findDelivery } from './records';

export type Role = keyof typeof PEOPLE;

/** Submitted content. Never edited after it is created. */
export interface DraftVersion {
  number: number;
  poNumber: string;
  equipmentTag: string;
  issue: string;
  request: string;
  sources: SourceKey[];
  /** The purchase order row as it was when this version was submitted. */
  delivery: Delivery;
  submittedBy: string;
}

export interface Decision {
  version: number;
  outcome: 'approved' | 'returned';
  reason: string | null;
  decidedBy: string;
}

export interface FollowUp {
  orderId: string;
  /**
   * outdated: approval was refused because a source record changed after submission.
   * unconfirmed: approved, but no reply came back from the save.
   */
  state: 'needs_input' | 'draft' | 'submitted' | 'returned' | 'outdated' | 'unconfirmed' | 'approved';
  equipmentTag: string | null;
  request: string;
  versions: DraftVersion[];
  decisions: Decision[];
  /** Set once, when the reviewer knows the approved version was saved. */
  recordId: string | null;
  /** How many times the approved version was sent to be saved. */
  attempts: number;
}

/** A row in the follow-up log. There is at most one for each work order. */
export interface SavedFollowUp {
  id: string;
  orderId: string;
  version: number;
}

export interface HistoryEvent {
  id: number;
  at: string;
  actor: string;
  orderId: string | null;
  action: string;
  detail: string | null;
}

export interface DemoState {
  role: Role;
  followUps: Record<string, FollowUp>;
  /** What was really saved, even if the reply never arrived. */
  saved: SavedFollowUp[];
  /** True once the visitor has simulated the PO-318 date change. */
  dateChanged: boolean;
  history: HistoryEvent[];
  /** Why the last action was refused, if it was. */
  error: string | null;
  /** Outcome of the last accepted action, for the status announcement. */
  notice: string | null;
}

export type Action =
  | { type: 'switch_role'; role: Role }
  | { type: 'start'; orderId: string }
  | { type: 'confirm_tag'; orderId: string; tag: string }
  | { type: 'edit_request'; orderId: string; request: string }
  | { type: 'submit'; orderId: string }
  | { type: 'approve'; orderId: string; version: number; loseReply?: boolean }
  | { type: 'retry'; orderId: string }
  | { type: 'change_date' }
  | { type: 'return'; orderId: string; version: number; reason: string }
  | { type: 'revise'; orderId: string }
  | { type: 'reset' };

export const MAX_TEXT = 600;

export function initialState(): DemoState {
  return {
    role: 'coordinator',
    followUps: {},
    saved: [],
    dateChanged: false,
    history: [
      {
        id: 1,
        at: CLOCK_START,
        actor: 'Demo',
        orderId: null,
        action: 'Loaded the sample records',
        detail: `${ORDERS.length} work orders, ${DELIVERIES.length} deliveries, ${ASSETS.length} assets`,
      },
    ],
    error: null,
    notice: null,
  };
}

export const latestVersion = (f: FollowUp) => f.versions.at(-1) ?? null;

export function missingFields(f: FollowUp): string[] {
  const missing: string[] = [];
  if (!f.equipmentTag) missing.push('Equipment tag');
  if (!f.request.trim()) missing.push('Request');
  return missing;
}

export interface RecordChange {
  label: string;
  was: string;
  now: string;
}

/** How the purchase order differs from the row a version was submitted with. */
export function recordChanges(version: DraftVersion, dateChanged: boolean): RecordChange[] {
  const now = findDelivery(version.poNumber, dateChanged);
  const show = (date: string | null) => (date ? formatDate(date) : 'blank');
  return ([['Required', 'required'], ['Expected', 'expected'], ['Received', 'received']] as const)
    .filter(([, field]) => version.delivery[field] !== now[field])
    .map(([label, field]) => ({ label, was: show(version.delivery[field]), now: show(now[field]) }));
}

/** Saves an approved follow-up, or finds the one already saved for this work order. */
export function saveOnce(saved: SavedFollowUp[], orderId: string, version: number) {
  const existing = saved.find((s) => s.orderId === orderId);
  if (existing) return { saved, record: existing, created: false };
  const record: SavedFollowUp = { id: `FU-${orderId.slice(3)}`, orderId, version };
  return { saved: [...saved, record], record, created: true };
}

function openingRequest(delivery: Delivery): string {
  return delivery.expected
    ? `Please confirm whether ${delivery.poNumber} (${delivery.item.toLowerCase()}) will arrive on ${formatDate(delivery.expected)}, and send the receipt once it is in.`
    : `Please give an expected delivery date for ${delivery.poNumber} (${delivery.item.toLowerCase()}).`;
}

/**
 * Applies one action. A refused action changes nothing except `error`, apart from an approval
 * refused because the evidence changed, which also marks the version as outdated.
 */
export function reduce(state: DemoState, action: Action): DemoState {
  if (action.type === 'reset') return { ...initialState(), notice: 'Demo reset. All changes were cleared.' };
  if (action.type === 'switch_role') {
    return { ...state, role: action.role, error: null, notice: `Now acting as ${PEOPLE[action.role].name}, ${action.role}.` };
  }

  const refuse = (error: string): DemoState => ({ ...state, error, notice: null });
  const log = (event: Pick<HistoryEvent, 'actor' | 'orderId' | 'action' | 'detail'>): HistoryEvent[] => {
    const id = state.history.length + 1;
    return [...state.history, { id, at: new Date(Date.parse(CLOCK_START) + (id - 1) * 60_000).toISOString(), ...event }];
  };

  if (action.type === 'change_date') {
    const waiting = Object.values(state.followUps).some(
      (f) => f.state === 'submitted' && latestVersion(f)?.poNumber === CHANGED_PO,
    );
    if (state.dateChanged) return refuse('The date change has already been simulated.');
    if (!waiting) return refuse(`Submit a follow-up on ${CHANGED_PO} first.`);
    const show = (changed: boolean) => formatDate(findDelivery(CHANGED_PO, changed).expected ?? '');
    return {
      ...state,
      dateChanged: true,
      error: null,
      notice: `Simulation: the ${CHANGED_PO} expected date changed.`,
      history: log({
        actor: 'Demo',
        orderId: null,
        action: `Simulated a date change on ${CHANGED_PO}`,
        detail: `Expected date moved from ${show(false)} to ${show(true)}`,
      }),
    };
  }

  const actor = PEOPLE[state.role];
  const order = findOrder(action.orderId);
  if (!order) return refuse('That work order is not in this project.');
  const finding = findingFor(order, currentDeliveries(state.dateChanged));
  const current = state.followUps[order.id];

  const save = (followUp: FollowUp, event?: { action: string; detail?: string | null }): DemoState => ({
    ...state,
    error: null,
    notice: event ? `${event.action}.` : null,
    followUps: { ...state.followUps, [order.id]: followUp },
    history: event
      ? log({ actor: actor.name, orderId: order.id, action: event.action, detail: event.detail ?? null })
      : state.history,
  });

  if (action.type === 'retry') {
    if (actor.role !== 'supervisor') return refuse('Only a supervisor can retry the save.');
    const version = current && latestVersion(current);
    if (!version || current.state !== 'unconfirmed') return refuse('There is no unconfirmed save to retry.');
    const { saved, record, created } = saveOnce(state.saved, order.id, version.number);
    const attempts = current.attempts + 1;
    return {
      ...save(
        { ...current, state: 'approved', recordId: record.id, attempts },
        {
          action: `Retried saving version ${version.number}`,
          detail: created
            ? `Attempt ${attempts}: follow-up ${record.id} recorded`
            : `Attempt ${attempts}: found ${record.id} already saved, so no second follow-up was created`,
        },
      ),
      saved,
    };
  }

  if (action.type === 'approve' || action.type === 'return') {
    if (actor.role !== 'supervisor') return refuse('Only a supervisor can decide on a follow-up.');
    const version = current && latestVersion(current);
    if (!version || current.state !== 'submitted') return refuse('There is no submitted follow-up to decide on.');
    if (version.number !== action.version) return refuse('A newer version was submitted. Review that one instead.');
    if (version.submittedBy === actor.id) return refuse('You cannot decide on your own follow-up.');

    if (action.type === 'return') {
      const reason = action.reason.trim();
      if (!reason) return refuse('Give a reason so the coordinator knows what to change.');
      return save(
        {
          ...current,
          state: 'returned',
          decisions: [...current.decisions, { version: version.number, outcome: 'returned', reason, decidedBy: actor.id }],
        },
        { action: `Returned version ${version.number}`, detail: reason },
      );
    }
    const changes = recordChanges(version, state.dateChanged);
    if (changes.length > 0) {
      const what = changes.map((c) => `${c.label.toLowerCase()} date changed from ${c.was} to ${c.now}`).join(', ');
      return save(
        { ...current, state: 'outdated' },
        { action: `Could not approve version ${version.number}`, detail: `${version.poNumber} ${what} after it was submitted` },
      );
    }
    const { saved, record } = saveOnce(state.saved, order.id, version.number);
    const lost = action.loseReply === true;
    return {
      ...save(
        {
          ...current,
          state: lost ? 'unconfirmed' : 'approved',
          recordId: lost ? null : record.id,
          attempts: 1,
          decisions: [...current.decisions, { version: version.number, outcome: 'approved', reason: null, decidedBy: actor.id }],
        },
        {
          action: `Approved version ${version.number}`,
          detail: lost
            ? 'Attempt 1: no reply came back (simulated), so it is not known whether the follow-up was saved'
            : `Follow-up ${record.id} recorded`,
        },
      ),
      saved,
    };
  }

  if (actor.role !== 'coordinator') return refuse('Only the coordinator can prepare a follow-up.');

  if (action.type === 'start') {
    if (!finding.canFollowUp || !finding.delivery) return refuse('This work order does not need a delivery follow-up.');
    if (current) return refuse('This work order already has a follow-up.');
    return save(
      {
        orderId: order.id,
        state: order.equipmentTag ? 'draft' : 'needs_input',
        equipmentTag: order.equipmentTag,
        request: openingRequest(finding.delivery),
        versions: [],
        decisions: [],
        recordId: null,
        attempts: 0,
      },
      { action: 'Started a follow-up draft' },
    );
  }

  if (!current) return refuse('Start a follow-up draft first.');

  if (action.type === 'revise') {
    const last = latestVersion(current);
    if (!last || !finding.delivery || (current.state !== 'returned' && current.state !== 'outdated')) {
      return refuse('Only a returned or out-of-date follow-up can be revised.');
    }
    // Text the coordinator wrote is kept. The suggested text is rebuilt from the current row.
    const request = last.request === openingRequest(last.delivery) ? openingRequest(finding.delivery) : last.request;
    return save({ ...current, state: 'draft', request }, { action: `Started version ${current.versions.length + 1}` });
  }

  if (current.state !== 'needs_input' && current.state !== 'draft') {
    return refuse('A submitted follow-up cannot be edited.');
  }

  if (action.type === 'confirm_tag') {
    const asset = ASSETS.find((a) => a.tag === action.tag);
    if (!asset || asset.zone !== order.zone) return refuse(`Choose a tag from zone ${order.zone} of the asset register.`);
    return save(
      { ...current, equipmentTag: asset.tag, state: 'draft' },
      { action: `Confirmed equipment tag ${asset.tag}`, detail: sourceLabel(resolveSource(assetKey(asset.tag))) },
    );
  }

  if (action.type === 'edit_request') return save({ ...current, request: action.request.slice(0, MAX_TEXT) });

  const missing = missingFields(current);
  if (missing.length > 0 || !current.equipmentTag || !finding.delivery) {
    return refuse(`Complete before submitting: ${missing.join(', ')}.`);
  }
  const number = current.versions.length + 1;
  const { delivery } = finding;
  return save(
    {
      ...current,
      state: 'submitted',
      versions: [
        ...current.versions,
        {
          number,
          poNumber: delivery.poNumber,
          equipmentTag: current.equipmentTag,
          issue: finding.summary,
          request: current.request.trim(),
          sources: [orderKey(order.id), deliveryKey(delivery), followUpRule().key, assetKey(current.equipmentTag)],
          delivery,
          submittedBy: actor.id,
        },
      ],
    },
    { action: `Submitted version ${number}`, detail: `For review by ${PEOPLE.supervisor.name}` },
  );
}

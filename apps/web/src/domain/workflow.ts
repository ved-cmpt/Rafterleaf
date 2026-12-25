import { ASSETS, CLOCK_START, DELIVERIES, ORDERS, PEOPLE } from '../data/seed';
import type { Person } from '../data/types';
import { assetKey, deliveryKey, orderKey, sourceLabel, resolveSource, type SourceKey } from './evidence';
import { findingFor, findOrder, followUpRule } from './findings';
import { formatDate } from './dates';

export type Role = Person['role'];

/** Submitted content. Never edited after it is created. */
export interface DraftVersion {
  number: number;
  poNumber: string;
  equipmentTag: string;
  issue: string;
  request: string;
  sources: SourceKey[];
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
  state: 'needs_input' | 'draft' | 'submitted' | 'returned' | 'approved';
  equipmentTag: string | null;
  request: string;
  versions: DraftVersion[];
  decisions: Decision[];
  /** Set once, when a version is approved. */
  recordId: string | null;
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
  | { type: 'approve'; orderId: string; version: number }
  | { type: 'return'; orderId: string; version: number; reason: string }
  | { type: 'revise'; orderId: string }
  | { type: 'reset' };

export const MAX_TEXT = 600;

export function initialState(): DemoState {
  return {
    role: 'coordinator',
    followUps: {},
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

function openingRequest(orderId: string): string {
  const order = findOrder(orderId);
  const delivery = order && findingFor(order).delivery;
  if (!delivery) return '';
  return delivery.expected
    ? `Please confirm whether ${delivery.poNumber} (${delivery.item.toLowerCase()}) will arrive on ${formatDate(delivery.expected)}, and send the receipt once it is in.`
    : `Please give an expected delivery date for ${delivery.poNumber} (${delivery.item.toLowerCase()}).`;
}

/** Applies one action. A refused action changes nothing except `error`. */
export function reduce(state: DemoState, action: Action): DemoState {
  if (action.type === 'reset') return { ...initialState(), notice: 'Demo reset. All changes were cleared.' };
  if (action.type === 'switch_role') {
    return { ...state, role: action.role, error: null, notice: `Now acting as ${PEOPLE[action.role].name}, ${action.role}.` };
  }

  const refuse = (error: string): DemoState => ({ ...state, error, notice: null });
  const actor = PEOPLE[state.role];
  const order = findOrder(action.orderId);
  if (!order) return refuse('That work order is not in this project.');
  const finding = findingFor(order);
  const current = state.followUps[order.id];

  const save = (followUp: FollowUp, event?: { action: string; detail?: string | null }): DemoState => {
    const id = state.history.length + 1;
    return {
      ...state,
      error: null,
      notice: event ? `${event.action}.` : null,
      followUps: { ...state.followUps, [order.id]: followUp },
      history: event
        ? [
            ...state.history,
            {
              id,
              at: new Date(Date.parse(CLOCK_START) + (id - 1) * 60_000).toISOString(),
              actor: actor.name,
              orderId: order.id,
              action: event.action,
              detail: event.detail ?? null,
            },
          ]
        : state.history,
    };
  };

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
    const recordId = `FU-${order.id.slice(3)}`;
    return save(
      {
        ...current,
        state: 'approved',
        recordId,
        decisions: [...current.decisions, { version: version.number, outcome: 'approved', reason: null, decidedBy: actor.id }],
      },
      { action: `Approved version ${version.number}`, detail: `Follow-up ${recordId} recorded` },
    );
  }

  if (actor.role !== 'coordinator') return refuse('Only the coordinator can prepare a follow-up.');

  if (action.type === 'start') {
    if (!finding.canFollowUp) return refuse('This work order does not need a delivery follow-up.');
    if (current) return refuse('This work order already has a follow-up.');
    return save(
      {
        orderId: order.id,
        state: order.equipmentTag ? 'draft' : 'needs_input',
        equipmentTag: order.equipmentTag,
        request: openingRequest(order.id),
        versions: [],
        decisions: [],
        recordId: null,
      },
      { action: 'Started a follow-up draft' },
    );
  }

  if (!current) return refuse('Start a follow-up draft first.');

  if (action.type === 'revise') {
    if (current.state !== 'returned') return refuse('Only a returned follow-up can be revised.');
    return save({ ...current, state: 'draft' }, { action: `Started version ${current.versions.length + 1}` });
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
  const { poNumber } = finding.delivery;
  return save(
    {
      ...current,
      state: 'submitted',
      versions: [
        ...current.versions,
        {
          number,
          poNumber,
          equipmentTag: current.equipmentTag,
          issue: finding.summary,
          request: current.request.trim(),
          sources: [orderKey(order.id), deliveryKey(poNumber), followUpRule().key, assetKey(current.equipmentTag)],
          submittedBy: actor.id,
        },
      ],
    },
    { action: `Submitted version ${number}`, detail: `For review by ${PEOPLE.supervisor.name}` },
  );
}

import { ASSETS, DELIVERIES, DOCUMENTS, NOTES, ORDERS, TODAY } from '../data/seed';
import type { Asset, Delivery, WorkOrder } from '../data/types';
import { dayCount, daysBetween, formatDate, formatFullDate } from './dates';
import { clauseKey, currentRevision, deliveryKey, noteKey, orderKey, type SourceKey } from './evidence';

export type FindingKind =
  | 'late_forecast'
  | 'no_expected_date'
  | 'document_review'
  | 'document_conflict'
  | 'on_forecast'
  | 'received'
  | 'received_late';

export interface Claim {
  text: string;
  sources: SourceKey[];
}

export interface Finding {
  order: WorkOrder;
  delivery: Delivery | null;
  kind: FindingKind;
  /** Expected minus required, in calendar days. Null when unknown or already received. */
  forecastVariance: number | null;
  /** Received minus required, in calendar days. Null until a receipt exists. */
  actualVariance: number | null;
  summary: string;
  claims: Claim[];
  limits: string[];
  canFollowUp: boolean;
}

export const findOrder = (id: string | undefined) => ORDERS.find((o) => o.id === id) ?? null;
export const assetsInZone = (zone: Asset['zone']) => ASSETS.filter((a) => a.zone === zone);
export const needsAttention = (kind: FindingKind) =>
  kind === 'late_forecast' || kind === 'no_expected_date' || kind === 'document_review' || kind === 'document_conflict';

/** The clause that says what a delivery follow-up must contain. */
export function followUpRule(): { key: SourceKey; text: string } {
  const result = currentRevision('RC-07', TODAY);
  if (result.status !== 'current') throw new Error('No current receiving procedure');
  const clause = result.revision.clauses.find((c) => c.number === 4);
  if (!clause) throw new Error('The receiving procedure has no follow-up clause');
  return { key: clauseKey(result.revision, clause), text: clause.text };
}

/** Field notes are quoted, never summarised, so they only say what was written. */
export const noteClaims = (orderId: string): Claim[] =>
  NOTES.filter((n) => n.orderId === orderId).map((note) => ({
    text: `A field note from ${formatDate(note.date)} says: “${note.text}”`,
    sources: [noteKey(note.id)],
  }));

/** What the records say about the document an order depends on. */
function documentFinding(order: WorkOrder): Pick<Finding, 'kind' | 'summary' | 'claims' | 'limits'> {
  const { documentId } = order;
  const marked = { text: `${order.id} is marked for document review.`, sources: [orderKey(order.id)] };
  const result = documentId ? currentRevision(documentId, TODAY) : null;

  if (documentId && result?.status === 'conflict') {
    const stated = result.revisions.flatMap((doc) =>
      doc.clauses.map((clause) => ({ says: `Revision ${doc.revision} says “${clause.text}”`, key: clauseKey(doc, clause) })),
    );
    const numbers = result.revisions.map((d) => d.revision).join(' and ');
    const since = result.revisions[0]?.effective;
    return {
      kind: 'document_conflict',
      summary: 'Two current instructions disagree',
      claims: [
        marked,
        {
          text: `${documentId} revisions ${numbers} are both approved and took effect on ${since ? formatFullDate(since) : 'the same day'}. ${stated.map((s) => s.says).join(' ')}`,
          sources: stated.map((s) => s.key),
        },
      ],
      limits: [`Which revision of ${documentId} applies. A person has to decide.`],
    };
  }

  const draft = DOCUMENTS.find((d) => d.documentId === documentId && d.approval === 'draft');
  const clause = draft?.clauses[0];
  if (result?.status !== 'none' || !draft || !clause) throw new Error(`${order.id} has neither a delivery nor a document to review`);
  return {
    kind: 'document_review',
    summary: 'No approved document on file',
    claims: [
      marked,
      {
        text: `The only revision of ${documentId} on file is a draft, so there is no approved version to rely on.`,
        sources: [clauseKey(draft, clause)],
      },
    ],
    limits: [`Whether ${documentId} is acceptable. A person has to review it.`],
  };
}

function classify(delivery: Delivery): FindingKind {
  if (delivery.received) return delivery.received > delivery.required ? 'received_late' : 'received';
  if (!delivery.expected) return 'no_expected_date';
  return delivery.expected > delivery.required ? 'late_forecast' : 'on_forecast';
}

export function findingFor(order: WorkOrder, deliveries: readonly Delivery[] = DELIVERIES): Finding {
  const delivery = deliveries.find((d) => d.poNumber === order.poNumber) ?? null;
  let kind: FindingKind;
  const forecastVariance =
    delivery?.expected && !delivery.received ? daysBetween(delivery.required, delivery.expected) : null;
  const actualVariance = delivery?.received ? daysBetween(delivery.required, delivery.received) : null;

  const claims: Claim[] = [];
  const limits: string[] = [];
  let summary: string;

  if (!delivery) {
    const document = documentFinding(order);
    ({ kind, summary } = document);
    claims.push(...document.claims);
    limits.push(...document.limits);
  } else {
    kind = classify(delivery);
    const { shortName, poNumber, required, expected, received } = delivery;
    const source = [deliveryKey(delivery)];
    const due = formatDate(required);
    if (received) {
      const days = actualVariance ?? 0;
      const timing =
        days > 0 ? `${dayCount(days)} after` : days < 0 ? `${dayCount(days)} before` : 'the same day as';
      summary = days > 0 ? `Received ${dayCount(days)} late` : 'Received on time';
      claims.push({
        text: `The ${shortName} on ${poNumber} arrived on ${formatDate(received)}, ${timing} the ${due} requirement.`,
        sources: source,
      });
      if (order.status !== 'complete') limits.push('Whether the work itself is on schedule. The records only cover the delivery.');
    } else if (!expected) {
      summary = 'No expected delivery date';
      claims.push(
        { text: `${order.id} is waiting for the ${shortName}.`, sources: [orderKey(order.id)] },
        {
          text: `${poNumber} ${required < TODAY ? 'was' : 'is'} required by ${due}, but it has no expected delivery date and no receipt.`,
          sources: source,
        },
      );
      limits.push(`When the ${shortName} will arrive. No record gives a date.`);
    } else if (forecastVariance !== null && forecastVariance > 0) {
      summary = `Delivery expected ${dayCount(forecastVariance)} late`;
      claims.push(
        { text: `${order.id} is waiting for the ${shortName}.`, sources: [orderKey(order.id)] },
        {
          text: `${poNumber} shows ${formatDate(expected)} as the expected delivery date, ${dayCount(forecastVariance)} after the ${due} requirement. No receipt is recorded.`,
          sources: source,
        },
      );
      limits.push(
        `Whether ${formatDate(expected)} is confirmed. It is a forecast on the purchase order.`,
        'Whether work on site is delayed. The gap is between two delivery dates.',
      );
    } else {
      summary = 'Delivery expected on time';
      claims.push({
        text: `The ${shortName} on ${poNumber} is expected on ${formatDate(expected)}, in time for the ${due} requirement. No receipt is recorded yet.`,
        sources: source,
      });
      limits.push(`Whether ${formatDate(expected)} is confirmed. It is a forecast on the purchase order.`);
    }
  }

  claims.push(...noteClaims(order.id));

  const canFollowUp = kind === 'late_forecast' || kind === 'no_expected_date';
  if (canFollowUp) {
    claims.push({
      text: order.equipmentTag
        ? `A follow-up needs the purchase order number and equipment tag. ${order.id} has both.`
        : `A follow-up needs the purchase order number and equipment tag. ${order.id} has no equipment tag.`,
      sources: [followUpRule().key, orderKey(order.id)],
    });
  }

  return { order, delivery, kind, forecastVariance, actualVariance, summary, claims, limits, canFollowUp };
}

export const allFindings = (deliveries: readonly Delivery[] = DELIVERIES): Finding[] =>
  ORDERS.map((order) => findingFor(order, deliveries));

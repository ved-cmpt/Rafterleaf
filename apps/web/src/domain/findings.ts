import { ASSETS, DELIVERIES, DOCUMENTS, NOTES, ORDERS, TODAY } from '../data/seed';
import type { Asset, Delivery, WorkOrder } from '../data/types';
import { dayCount, daysBetween, formatDate } from './dates';
import { clauseKey, currentRevision, deliveryKey, noteKey, orderKey, type SourceKey } from './evidence';

export type FindingKind =
  | 'late_forecast'
  | 'no_expected_date'
  | 'document_review'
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
  kind === 'late_forecast' || kind === 'no_expected_date' || kind === 'document_review';

/** The clause that says what a delivery follow-up must contain. */
export function followUpRule(): { key: SourceKey; text: string } {
  const doc = currentRevision('RC-07', TODAY);
  const clause = doc?.clauses.find((c) => c.number === 4);
  if (!doc || !clause) throw new Error('No current receiving procedure');
  return { key: clauseKey(doc, clause), text: clause.text };
}

function classify(delivery: Delivery | null): FindingKind {
  if (!delivery) return 'document_review';
  if (delivery.received) return delivery.received > delivery.required ? 'received_late' : 'received';
  if (!delivery.expected) return 'no_expected_date';
  return delivery.expected > delivery.required ? 'late_forecast' : 'on_forecast';
}

export function findingFor(order: WorkOrder): Finding {
  const delivery = DELIVERIES.find((d) => d.poNumber === order.poNumber) ?? null;
  const kind = classify(delivery);
  const forecastVariance =
    delivery?.expected && !delivery.received ? daysBetween(delivery.required, delivery.expected) : null;
  const actualVariance = delivery?.received ? daysBetween(delivery.required, delivery.received) : null;
  const canFollowUp = kind === 'late_forecast' || kind === 'no_expected_date';

  const claims: Claim[] = [];
  const limits: string[] = [];
  let summary: string;

  if (!delivery) {
    const doc = DOCUMENTS.find((d) => d.documentId === order.documentId);
    const clause = doc?.clauses[0];
    if (!doc || !clause) throw new Error(`${order.id} has neither a delivery nor a document`);
    summary = 'No approved document on file';
    claims.push(
      { text: `${order.id} is marked for document review.`, sources: [orderKey(order.id)] },
      {
        text: `The only revision of ${doc.documentId} on file is a draft, so there is no approved version to rely on.`,
        sources: [clauseKey(doc, clause)],
      },
    );
    limits.push(`Whether ${doc.documentId} is acceptable. A person has to review it.`);
  } else {
    const { shortName, poNumber, required, expected, received } = delivery;
    const source = [deliveryKey(poNumber)];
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
          text: `${poNumber} was required by ${due}, but it has no expected delivery date and no receipt.`,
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

  for (const note of NOTES.filter((n) => n.orderId === order.id)) {
    claims.push({
      text: `A field note from ${formatDate(note.date)} also reports the kit as pending.`,
      sources: [noteKey(note.id)],
    });
  }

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

export const ALL_FINDINGS: readonly Finding[] = ORDERS.map(findingFor);

import type { Facts } from '../domain/brief';
import { formatDate } from '../domain/dates';
import type { ChangeOut, DocumentOut, FollowUpOut, OrderDetail, OrderListItem } from './api-types';
import type { Call } from './live';

/** Every page of the work order list. */
export async function allOrders(call: Call, signal: AbortSignal, query: { q?: string; status?: string } = {}) {
  const items: OrderListItem[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: OrderListItem[]; nextCursor: string | null } = await call('GET /orders', { query: { ...query, limit: 50, cursor }, signal });
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

const FOLLOW_UP_CLAUSE = /^RC-07@\d+:p\d+:c4$/;

/** The facts behind a finding from the API, in the shape the demo uses too. */
export function liveFacts({ order, delivery, finding, notes, zoneAssets }: OrderDetail, document: DocumentOut | null, followUp: FollowUpOut | null): Facts {
  return {
    order,
    kind: finding.kind,
    delivery,
    document: document && {
      title: document.title,
      revisions: document.revisions.flatMap((r) => {
        const clause = r.clauses[0];
        return clause ? [{ ...r, text: clause.text, source: clause.source }] : [];
      }),
    },
    notes,
    zoneAssets,
    rule: finding.claims.flatMap((c) => c.sources).find((key) => FOLLOW_UP_CLAUSE.test(key)) ?? null,
    confirmedTag: order.equipmentTag ? null : (followUp?.equipmentTag ?? null),
  };
}

/** One work order with everything its page needs. */
export async function loadOrder(call: Call, signal: AbortSignal, id: string) {
  const [detail, followUps] = await Promise.all([
    call('GET /orders/{order_id}', { params: { order_id: id }, signal }),
    call('GET /follow-ups', { signal }),
  ]);
  const { documentId } = detail.order;
  const document = documentId ? await call('GET /documents/{document_id}', { params: { document_id: documentId }, signal }) : null;
  const followUp = followUps.items.find((f) => f.orderId === id) ?? null;
  return { detail, followUp, facts: liveFacts(detail, document, followUp) };
}

/** Facts for every work order. The list leaves out delivery dates, so each order is read as well. */
export async function loadAllFacts(call: Call, signal: AbortSignal) {
  const [orders, followUps] = await Promise.all([allOrders(call, signal), call('GET /follow-ups', { signal })]);
  const facts = await Promise.all(
    orders.map(async ({ id, documentId }) => {
      const [detail, document] = await Promise.all([
        call('GET /orders/{order_id}', { params: { order_id: id }, signal }),
        documentId ? call('GET /documents/{document_id}', { params: { document_id: documentId }, signal }) : null,
      ]);
      return liveFacts(detail, document, followUps.items.find((f) => f.orderId === id) ?? null);
    }),
  );
  return { facts, followUps: followUps.items };
}

/** "delivery.expected" and "2027-05-26" as "Delivery expected" and "May 26". */
export const recordChange = ({ field, submitted, current }: ChangeOut) => {
  const show = (value: string | null) => (value === null ? 'blank' : /^\d{4}-\d\d-\d\d$/.test(value) ? formatDate(value) : value);
  const words = field.replace('.', ' ').replaceAll('_', ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1), was: show(submitted), now: show(current) };
};

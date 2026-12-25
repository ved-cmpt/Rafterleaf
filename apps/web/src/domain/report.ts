import { TODAY } from '../data/seed';
import type { Delivery, IsoDate, WorkOrder } from '../data/types';
import { dayCount, weekOf } from './dates';
import { deliveryKey, orderKey, type SourceKey } from './evidence';
import { allFindings } from './findings';
import { currentDeliveries } from './records';
import type { DemoState } from './workflow';

export const WEEK = weekOf(TODAY);
export const GROUPS = ['received', 'late', 'no_date', 'review'] as const;
export type Group = (typeof GROUPS)[number];

export interface ReportRow {
  group: Group;
  order: WorkOrder;
  delivery: Delivery | null;
  /** Actual variance once received, forecast variance before that. Null when unknown. */
  variance: number | null;
  detail: string;
  source: SourceKey;
}

export type Report = Record<Group, ReportRow[]>;

const inWeek = (date: IsoDate | null) => date !== null && date >= WEEK.start && date <= WEEK.end;

function arrival(days: number): string {
  if (days === 0) return 'Arrived on the required date';
  return `Arrived ${dayCount(days)} ${days > 0 ? 'late' : 'early'}`;
}

/** Every count in the report is the length of one of these lists. */
export function weeklyReport({ followUps, dateChanged }: Pick<DemoState, 'followUps' | 'dateChanged'>): Report {
  const report: Report = { received: [], late: [], no_date: [], review: [] };
  for (const { order, delivery, kind, forecastVariance, actualVariance, summary } of allFindings(currentDeliveries(dateChanged))) {
    const add = (group: Group, detail: string, variance: number | null, source: SourceKey) =>
      report[group].push({ group, order, delivery, detail, variance, source });

    if (delivery) {
      const key = deliveryKey(delivery);
      if (inWeek(delivery.received)) add('received', arrival(actualVariance ?? 0), actualVariance, key);
      if (kind === 'late_forecast' && (inWeek(delivery.required) || inWeek(delivery.expected))) {
        add('late', summary, forecastVariance, key);
      }
      if (kind === 'no_expected_date' && inWeek(delivery.required)) add('no_date', summary, null, key);
    }
    if (order.status === 'needs_review' && inWeek(order.planned)) add('review', summary, null, orderKey(order.id));
    const followUp = followUps[order.id];
    if (followUp?.state === 'submitted') {
      add('review', `Follow-up version ${followUp.versions.length} is waiting for a decision`, null, orderKey(order.id));
    }
  }
  return report;
}

/** Quotes a cell. Text that a spreadsheet would run as a formula is stored as plain text instead. */
export function csvCell(value: string | number | null): string {
  const text = String(value ?? '');
  const safe = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

const COLUMNS = ['Group', 'Work order', 'Title', 'Purchase order', 'Item', 'Required', 'Expected', 'Received', 'Days from required', 'Detail', 'Source'];

export function reportCsv(rows: readonly ReportRow[], names: Record<Group, string>): string {
  const lines = rows.map(({ group, order, delivery, variance, detail, source }) => [
    names[group],
    order.id,
    order.title,
    delivery?.poNumber ?? null,
    delivery?.item ?? null,
    delivery?.required ?? null,
    delivery && (delivery.expected ?? 'unknown'),
    delivery && (delivery.received ?? 'not received'),
    delivery && (variance ?? 'unknown'),
    detail,
    source,
  ]);
  return [COLUMNS, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

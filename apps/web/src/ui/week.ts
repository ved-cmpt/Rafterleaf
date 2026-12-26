import { gapOf, type FactKind, type Facts } from '../domain/brief';
import { formatDate } from '../domain/dates';
import type { SourceKey } from '../domain/evidence';
import type { Group } from '../domain/report';

/** The order the week is shown in: problems first. */
export const SHOWN_GROUPS: Group[] = ['late', 'no_date', 'review', 'received'];

export interface WeekRow {
  orderId: string;
  title: string;
  line: string;
  source: SourceKey;
}

export type Week = Record<Group, WeekRow[]>;

const weekday = new Intl.DateTimeFormat('en-CA', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
/** "Tuesday, May 18". */
export const formatWeekday = (date: string) => weekday.format(Date.parse(`${date}T00:00:00Z`));

/** Why a work order is counted under a document review. */
export const reviewReason = (kind: FactKind) =>
  kind === 'document_conflict' ? 'two current instructions disagree' : kind === 'document_current' ? 'marked for document review' : 'no approved document on file';

/** The dates behind a delivery count, such as "needed May 17, expected May 21, 4 days late". */
export function deliveryLine(delivery: Facts['delivery']): string {
  if (!delivery) return 'no delivery';
  const { required, expected, received } = delivery;
  const needed = `needed ${formatDate(required)}`;
  if (!received && !expected) return `${needed}, no expected date`;
  const gap = gapOf({ delivery }) ?? 0;
  const timing = gap === 0 ? 'on time' : `${Math.abs(gap)} ${Math.abs(gap) === 1 ? 'day' : 'days'} ${gap > 0 ? 'late' : 'early'}`;
  return `${needed}, ${received ? `received ${formatDate(received)}` : `expected ${formatDate(expected ?? '')}`}, ${timing}`;
}

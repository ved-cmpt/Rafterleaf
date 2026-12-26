import type { Group } from '../domain/report';
import type { ReportOut } from './api-types';
import type { Call } from './live';
import { loadAllFacts } from './records';

/** The server counts documents only. Follow-ups that wait are on the review page. */
export const LIVE_REVIEW_LABEL = 'Needs document review';

export const REPORT_LINE = {
  late: 'forecastLate',
  no_date: 'noExpectedDate',
  review: 'waitingForReview',
  received: 'received',
} as const satisfies Record<Group, keyof ReportOut>;

/** The weekly report with the facts of every work order. About 15 requests, so a page asks once. */
export async function loadWeek(call: Call, signal: AbortSignal) {
  const [report, { facts, followUps }] = await Promise.all([call('GET /reports/weekly', { signal }), loadAllFacts(call, signal)]);
  return { report, facts, followUps };
}

/** One group of the live report. The route itself takes no group. */
export const liveReportPath = (group: Group | null) => (group ? `/live/report?group=${group}` : '/live/report');

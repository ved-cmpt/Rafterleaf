import { useSearchParams } from 'react-router';
import type { Facts } from '../../domain/brief';
import type { Group } from '../../domain/report';
import { GROUP_LABEL } from '../../ui/labels';
import { ReportView } from '../../ui/ReportView';
import { timelineRows } from '../../ui/Timeline';
import { deliveryLine, reviewReason, SHOWN_GROUPS, type WeekRow } from '../../ui/week';
import type { ReportOut } from '../api-types';
import { useLoad } from '../live';
import { LoadStatus } from '../Status';
import { LIVE_REVIEW_LABEL, liveReportPath, loadWeek, REPORT_LINE } from '../week';

const MEANING: Record<Group, string> = {
  received: 'deliveries with a receipt dated this week.',
  late: 'nothing received, and the expected date is after the required date.',
  no_date: 'no expected date and no receipt.',
  review: 'work orders marked for a document review. Follow-ups are on the review page.',
};

function rowsOf(group: Group, report: ReportOut, facts: Facts[]): WeekRow[] {
  const { orderIds, sources } = report[REPORT_LINE[group]];
  return orderIds.flatMap((id, i) => {
    const found = facts.find((f) => f.order.id === id);
    if (!found) return [];
    return [{
      orderId: id,
      title: found.order.title,
      line: group === 'review' ? reviewReason(found.kind) : deliveryLine(found.delivery),
      source: sources[i] ?? found.order.source,
    }];
  });
}

export function LiveReport() {
  const load = useLoad('week', loadWeek);
  const asked = useSearchParams()[0].get('group');
  const { data } = load;
  return (
    <ReportView
      selected={SHOWN_GROUPS.find((g) => g === asked) ?? null}
      path={liveReportPath}
      notice={<LoadStatus load={load} />}
      data={data && {
        week: {
          received: rowsOf('received', data.report, data.facts),
          late: rowsOf('late', data.report, data.facts),
          no_date: rowsOf('no_date', data.report, data.facts),
          review: rowsOf('review', data.report, data.facts),
        },
        weekStart: data.report.weekStart,
        weekEnd: data.report.weekEnd,
        asOf: data.report.asOf,
        timeline: timelineRows(data.facts),
        labels: { ...GROUP_LABEL, review: LIVE_REVIEW_LABEL },
        meaning: MEANING,
      }}
    />
  );
}

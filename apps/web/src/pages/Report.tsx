import { useParams } from 'react-router';
import { TODAY } from '../data/seed';
import { factsOf } from '../domain/brief';
import { allFindings } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import { GROUPS, reportCsv, WEEK, weeklyReport, type Group, type Report as Records, type ReportRow } from '../domain/report';
import { DateChangeNote } from '../ui/DateChangeNote';
import { useDemo } from '../ui/demo';
import { Download, Printer } from '../ui/icons';
import { GROUP_LABEL } from '../ui/labels';
import { ReportView } from '../ui/ReportView';
import { timelineRows } from '../ui/Timeline';
import { deliveryLine, type WeekRow } from '../ui/week';
import { NotFound } from './NotFound';

const MEANING: Record<Group, string> = {
  received: 'deliveries with a receipt dated this week.',
  late: 'nothing received, and the expected date is after the required date. Either date falls in this week.',
  no_date: 'required this week, with no expected date and no receipt.',
  review: 'work orders planned this week that need a document review, and follow-ups waiting for a decision.',
};

function download(rows: ReportRow[]) {
  // The byte order mark makes spreadsheet apps read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(['\uFEFF', reportCsv(rows, GROUP_LABEL)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `cedar-yard-week-${WEEK.start}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Follow-ups and documents say why they are counted. Deliveries show their dates. */
const shown = ({ group, order, delivery, detail, source }: ReportRow): WeekRow => ({
  orderId: order.id,
  title: order.title,
  line: group === 'review' ? lowerFirst(detail) : deliveryLine(delivery && { ...delivery, source }),
  source,
});

const weekOf = (report: Records) => ({
  received: report.received.map(shown),
  late: report.late.map(shown),
  no_date: report.no_date.map(shown),
  review: report.review.map(shown),
});

export function Report() {
  const { state } = useDemo();
  const { group } = useParams();
  const selected = GROUPS.find((g) => g === group) ?? null;
  if (group && !selected) return <NotFound />;
  const report = weeklyReport(state);
  const facts = allFindings(currentDeliveries(state.dateChanged)).map((f) => factsOf(f));
  return (
    <ReportView
      selected={selected}
      path={(g) => (g ? `/report/${g}` : '/report')}
      notice={<DateChangeNote page="report" />}
      actions={
        <>
          <button type="button" className="btn small" onClick={() => download((selected ? [selected] : GROUPS).flatMap((g) => report[g]))}>
            <Download />Download {selected ? 'these records' : 'CSV'}
          </button>
          <button type="button" className="btn small" onClick={() => window.print()}><Printer />Print</button>
        </>
      }
      data={{
        week: weekOf(report),
        weekStart: WEEK.start,
        weekEnd: WEEK.end,
        asOf: TODAY,
        timeline: timelineRows(facts),
        labels: GROUP_LABEL,
        meaning: MEANING,
      }}
    />
  );
}

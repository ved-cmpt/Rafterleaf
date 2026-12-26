import { OverviewView } from '../../ui/OverviewView';
import { useLoad, useWorkspace } from '../live';
import { LoadStatus } from '../Status';
import { LIVE_REVIEW_LABEL, liveReportPath, loadWeek } from '../week';

export function LiveOverview() {
  const { session } = useWorkspace();
  const load = useLoad('week', loadWeek);
  const { data } = load;
  return (
    <OverviewView
      notice={<LoadStatus load={load} />}
      data={data && {
        today: data.report.asOf,
        facts: data.facts,
        counts: {
          late: data.report.forecastLate.count,
          no_date: data.report.noExpectedDate.count,
          review: data.report.waitingForReview.count,
          received: data.report.received.count,
        },
        reviewLabel: LIVE_REVIEW_LABEL,
        reportPath: liveReportPath,
        followUps: data.followUps,
        decider: session.personas.find((p) => p.role === 'supervisor')?.name ?? 'the supervisor',
      }}
    />
  );
}

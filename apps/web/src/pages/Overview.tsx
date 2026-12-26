import { PEOPLE, TODAY } from '../data/seed';
import { factsOf } from '../domain/brief';
import { allFindings } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import { weeklyReport } from '../domain/report';
import { DateChangeNote } from '../ui/DateChangeNote';
import { useDemo } from '../ui/demo';
import { OverviewView } from '../ui/OverviewView';

const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function Overview() {
  const { state } = useDemo();
  const { late, no_date, review, received } = weeklyReport(state);
  const followUps = Object.values(state.followUps);
  const waiting = followUps.filter((f) => f.state === 'submitted').length;
  return (
    <OverviewView
      notice={<DateChangeNote page="overview" />}
      data={{
        today: TODAY,
        facts: allFindings(currentDeliveries(state.dateChanged)).map((f) => factsOf(f, state.followUps[f.order.id]?.equipmentTag)),
        counts: { late: late.length, no_date: no_date.length, review: review.length, received: received.length },
        reviewDetail: waiting > 0 ? `${many(review.length - waiting, 'document')}, ${many(waiting, 'follow-up')}` : null,
        reportPath: (group) => `/report/${group}`,
        followUps,
        decider: PEOPLE.supervisor.name,
      }}
    />
  );
}

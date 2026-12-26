import { TODAY } from '../data/seed';
import { factsOf } from '../domain/brief';
import { allFindings } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import { useDemo } from '../ui/demo';
import { Page } from '../ui/Page';
import { Timeline, timelineRows } from '../ui/Timeline';

/* Placeholder. */
export function Overview() {
  const { state } = useDemo();
  const facts = allFindings(currentDeliveries(state.dateChanged)).map((f) => factsOf(f, state.followUps[f.order.id]?.equipmentTag));
  return (
    <Page title="Overview">
      <section className="card"><div className="card-head"><h2>Deliveries</h2></div><Timeline rows={timelineRows(facts)} today={TODAY} /></section>
    </Page>
  );
}

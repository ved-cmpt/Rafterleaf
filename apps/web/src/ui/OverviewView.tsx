import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { IsoDate } from '../data/types';
import { gapOf, startHere, type AttentionItem, type Facts } from '../domain/brief';
import type { Group } from '../domain/report';
import type { FollowUp } from '../domain/workflow';
import { useBase } from './base';
import { Tile } from './Chip';
import { Check, ChevronRight } from './icons';
import { GROUP_STATUS, kindStatus } from './labels';
import { Page } from './Page';
import { spanText, Timeline, timelineRows, timelineSpan } from './Timeline';
import { formatWeekday, SHOWN_GROUPS } from './week';

type State = FollowUp['state'];

const PROGRESS: Partial<Record<State, string>> = {
  submitted: 'follow-up is waiting for a decision',
  returned: 'follow-up was sent back',
  outdated: 'follow-up is out of date',
  unconfirmed: 'follow-up save is not confirmed',
  approved: 'follow-up approved',
};

const waits = (state: State | undefined) => state === 'submitted' || state === 'unconfirmed';

function Attention({ item, facts, state, first }: { item: AttentionItem; facts: Facts | undefined; state: State | undefined; first: boolean }) {
  const base = useBase();
  const done = state === 'approved';
  const { tone, icon } = kindStatus(item.kind, facts ? gapOf(facts) : null);
  const progress = state && PROGRESS[state];
  return (
    <li className={first && tone === 'red' ? 'overview-first' : undefined}>
      <Link to={waits(state) ? `${base}/review?order=${item.orderId}` : `${base}/orders/${item.orderId}`}>
        <Tile tone={done ? 'green' : tone} icon={done ? Check : icon} />
        <div><b>{item.title}</b><span>{progress ? `${item.orderId}, ${progress}` : item.detail}</span></div>
        <ChevronRight />
      </Link>
    </li>
  );
}

export interface OverviewData {
  today: IsoDate;
  facts: Facts[];
  /** Taken from the weekly report, so the two pages always agree. */
  counts: Record<Group, number>;
  reviewLabel?: string;
  /** What the review count is made of, when it holds more than documents. */
  reviewDetail?: string | null;
  reportPath: (group: Group) => string;
  followUps: { orderId: string; state: State }[];
  decider: string;
}

const headline = (n: number) => (n === 0 ? 'Nothing needs attention' : `${n} work ${n === 1 ? 'order needs' : 'orders need'} attention`);

/** What needs a person today. Every number and row opens the records it was worked out from. */
export function OverviewView({ data, notice }: { data: OverviewData | null; notice?: ReactNode }) {
  const base = useBase();
  if (!data) return <Page title="Overview">{notice}</Page>;
  const { today, followUps, decider } = data;
  const items = startHere(data.facts);
  const waiting = followUps.filter((f) => waits(f.state)).length;
  return (
    <Page
      title="Overview"
      heading={headline(items.length)}
      sub={
        <>
          {formatWeekday(today)}, on a simulated clock
          {waiting > 0 && <>. <Link to={`${base}/review`}>{waiting} {waiting === 1 ? 'follow-up is' : 'follow-ups are'} waiting for {decider}</Link></>}
        </>
      }
    >
      {notice}
      <Overall data={data} items={items} />
    </Page>
  );
}

function Overall({ data, items }: { data: OverviewData; items: AttentionItem[] }) {
  const { today, facts, counts, reviewLabel = GROUP_STATUS.review.label, reviewDetail, reportPath, followUps } = data;
  const base = useBase();
  const stateOf = (id: string) => followUps.find((f) => f.orderId === id)?.state;
  const next = items.find((item) => stateOf(item.orderId) !== 'approved');
  const { from, to } = timelineSpan(today);
  return (
    <>
      <ul className="overview-counts" aria-label="Counts for this week">
        {SHOWN_GROUPS.map((group) => {
          const { tone, icon, label } = GROUP_STATUS[group];
          const review = group === 'review';
          return (
            <li key={group}>
              <Link to={reportPath(group)}>
                <div>
                  <b>{counts[group]}</b>{' '}
                  <span>{review ? reviewLabel : label}</span>
                  {review && reviewDetail && <small>{reviewDetail}</small>}
                </div>
                <Tile tone={tone} icon={icon} />
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="overview-two">
        <section className="card" aria-labelledby="start-here">
          <div className="card-head"><h2 id="start-here">Start here</h2><Link to={`${base}/orders`}>All work orders</Link></div>
          <ul className="links">
            {items.map((item) => (
              <Attention
                key={item.orderId}
                item={item}
                facts={facts.find((f) => f.order.id === item.orderId)}
                state={stateOf(item.orderId)}
                first={item === next}
              />
            ))}
          </ul>
        </section>
        <section className="card" aria-labelledby="deliveries">
          <div className="card-head"><h2 id="deliveries">Deliveries, {spanText(from, to)}</h2><Link to={`${base}/report`}>Weekly report</Link></div>
          <Timeline rows={timelineRows(facts)} today={today} base={base} />
        </section>
      </div>
    </>
  );
}

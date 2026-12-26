import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { TODAY } from '../data/seed';
import { factsOf } from '../domain/brief';
import { findingFor, findOrder } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import { KeptText } from '../live/Status';
import { useDemo } from '../ui/demo';
import { DemoFollowUp } from '../ui/FollowUp';
import { OrderView } from '../ui/OrderView';
import { NotFound } from './NotFound';

export function Order() {
  const { id = '' } = useParams();
  return <DemoOrder key={id} id={id} />;
}

/** A work order from the built-in records. Its guided question shows the same. */
export function DemoOrder({ id, children }: { id: string; children?: ReactNode }) {
  const { state } = useDemo();
  const order = findOrder(id);
  if (!order) return <NotFound />;
  const finding = findingFor(order, currentDeliveries(state.dateChanged));
  const facts = factsOf(finding, state.followUps[id]?.equipmentTag);
  return (
    <OrderView
      id={id}
      base=""
      today={TODAY}
      facts={facts}
      limits={finding.limits}
      followUp={finding.canFollowUp ? (sourcing) => <DemoFollowUp facts={facts} issue={finding.summary} sourcing={sourcing} /> : undefined}
    >
      {children}
      <KeptText orderId={id} />
    </OrderView>
  );
}

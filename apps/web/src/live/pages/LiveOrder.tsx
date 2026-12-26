import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { OrderView } from '../../ui/OrderView';
import { useLoad, useWorkspace } from '../live';
import { LiveFollowUp } from '../LiveFollowUp';
import { loadOrder } from '../records';
import { LoadStatus } from '../Status';

export function LiveOrder() {
  const { id = '' } = useParams();
  return <OrderFromApi key={id} id={id} />;
}

/** A work order from the API. Its guided question shows the same. */
export function OrderFromApi({ id, children }: { id: string; children?: ReactNode }) {
  const { session } = useWorkspace();
  const load = useLoad(`order ${id}`, (call, signal) => loadOrder(call, signal, id));
  const { data, reload } = load;
  const finding = data?.detail.finding;
  return (
    <OrderView
      id={id}
      base="/live"
      today={session.project.today}
      facts={data?.facts ?? null}
      limits={finding?.limits ?? []}
      notice={<LoadStatus load={load} />}
      followUp={data && finding && (finding.canFollowUp || data.followUp)
        ? (sourcing) => <LiveFollowUp facts={data.facts} issue={finding.summary} followUp={data.followUp} reload={reload} sourcing={sourcing} />
        : undefined}
    >
      {children}
    </OrderView>
  );
}

import { Link, useParams } from 'react-router';
import { formatDate } from '../../domain/dates';
import { Answer, claimSources, WithEvidence } from '../../ui/Investigation';
import { STATUS_LABEL } from '../../ui/labels';
import { Page } from '../../ui/Page';
import type { OrderDetail } from '../api-types';
import { LiveFollowUp } from '../LiveFollowUp';
import { useLoad } from '../live';
import { LoadStatus } from '../Status';

const claimsOf = ({ finding, notes }: OrderDetail) => [
  ...finding.claims,
  ...notes.map((n) => ({ text: `A field note from ${formatDate(n.date)} says: “${n.text}”`, sources: [n.source] })),
];

export function LiveOrder() {
  const { id = '' } = useParams();
  const load = useLoad(`order ${id}`, async (call, signal) => {
    const [detail, followUps] = await Promise.all([
      call('GET /orders/{order_id}', { params: { order_id: id }, signal }),
      call('GET /follow-ups', { signal }),
    ]);
    return { detail, followUp: followUps.items.find((f) => f.orderId === id) ?? null };
  });
  const { data } = load;
  const order = data?.detail.order;

  return (
    <Page
      key={id}
      title={order ? `${order.id} ${order.title}` : id}
      intro={
        <>
          {order && `${STATUS_LABEL[order.status]}. Zone ${order.zone}. Planned for ${formatDate(order.planned)}. `}
          <Link to="/live/orders">All work orders</Link>
        </>
      }
    >
      <LoadStatus load={load} />
      {data && order && <Investigation {...data} reload={load.reload} />}
    </Page>
  );
}

function Investigation({ detail, followUp, reload }: {
  detail: OrderDetail;
  followUp: Parameters<typeof LiveFollowUp>[0]['followUp'];
  reload: () => void;
}) {
  const { order, delivery, finding } = detail;
  const claims = claimsOf(detail);
  const lead = delivery?.source ?? claims.find((c) => !c.sources[0]?.includes(':Orders:'))?.sources[0] ?? order.source;
  return (
    <WithEvidence
      sources={claimSources(claims)}
      initial={lead}
      main={(open, selected) => (
        <Answer
          heading={finding.canFollowUp ? `What is holding up ${order.id}?` : `What do the records show for ${order.id}?`}
          status={followUp?.equipmentTag && finding.status === 'needs_input' ? 'answered' : finding.status}
          claims={claims}
          limits={finding.limits}
          open={open}
          selected={selected}
        />
      )}
      extra={
        finding.canFollowUp || followUp
          ? (open, selected) => <LiveFollowUp detail={detail} followUp={followUp} reload={reload} open={open} selected={selected} />
          : undefined
      }
    />
  );
}

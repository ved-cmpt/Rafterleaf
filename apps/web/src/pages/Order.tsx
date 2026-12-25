import { Link, useParams } from 'react-router';
import { formatDate } from '../domain/dates';
import { findingFor, findOrder } from '../domain/findings';
import { FollowUpPanel } from '../ui/FollowUpPanel';
import { Answer, findingSources, leadSource, WithEvidence } from '../ui/Investigation';
import { STATUS_LABEL } from '../ui/labels';
import { Page } from '../ui/Page';
import { NotFound } from './NotFound';

export function Order() {
  const { id } = useParams();
  const order = findOrder(id);
  if (!order) return <NotFound />;
  const finding = findingFor(order);

  return (
    <Page
      key={order.id}
      title={`${order.id} ${order.title}`}
      intro={
        <>
          {STATUS_LABEL[order.status]}. Zone {order.zone}. Planned for {formatDate(order.planned)}.{' '}
          <Link to="/orders">All work orders</Link>
        </>
      }
    >
      <WithEvidence
        sources={findingSources(finding)}
        initial={leadSource(finding)}
        main={(open, selected) => <Answer finding={finding} open={open} selected={selected} />}
        extra={
          finding.canFollowUp
            ? (open, selected) => <FollowUpPanel finding={finding} open={open} selected={selected} />
            : undefined
        }
      />
    </Page>
  );
}

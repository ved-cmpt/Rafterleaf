import { Link, useParams } from 'react-router';
import { casePath, CASES } from '../domain/cases';
import { runPath } from '../domain/runs';
import { formatDate } from '../domain/dates';
import { findingFor, findOrder } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import { useDemo } from '../ui/demo';
import { FollowUpPanel } from '../ui/FollowUpPanel';
import { Answer, findingHeading, findingSources, leadSource, WithEvidence } from '../ui/Investigation';
import { STATUS_LABEL } from '../ui/labels';
import { Page } from '../ui/Page';
import { KeptText } from '../live/Status';
import { NotFound } from './NotFound';

export function Order() {
  const { id } = useParams();
  const { state } = useDemo();
  const order = findOrder(id);
  if (!order) return <NotFound />;
  const finding = findingFor(order, currentDeliveries(state.dateChanged));
  const guided = CASES.find((c) => c.orderId === order.id);
  const isCasePage = guided && casePath(guided) === `/orders/${order.id}`;
  // The tag question is settled once someone confirms a tag in the follow-up.
  const status = isCasePage && state.followUps[order.id]?.equipmentTag ? 'answered' : guided?.status;

  return (
    <Page
      key={order.id}
      title={`${order.id} ${order.title}`}
      intro={
        <>
          {STATUS_LABEL[order.status]}. Zone {order.zone}. Planned for {formatDate(order.planned)}.{' '}
          <Link to="/orders">All work orders</Link>
          {guided && !isCasePage && <span className="case-link">Guided case: <Link to={casePath(guided)}>{guided.question}</Link></span>}
          {isCasePage && (
            <span className="case-link">Real AI answer to “{guided.question}”: <Link to={runPath(guided.id)}>see the recorded run</Link></span>
          )}
        </>
      }
    >
      <WithEvidence
        sources={findingSources(finding)}
        initial={leadSource(finding)}
        main={(open, selected) => (
          <Answer
            heading={findingHeading(finding)}
            status={isCasePage ? status : undefined}
            claims={finding.claims}
            limits={finding.limits}
            open={open}
            selected={selected}
          />
        )}
        extra={
          finding.canFollowUp
            ? (open, selected) => <FollowUpPanel finding={finding} open={open} selected={selected} />
            : undefined
        }
      />
      <KeptText orderId={order.id} />
    </Page>
  );
}

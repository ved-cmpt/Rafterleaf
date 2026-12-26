import { useNavigate, useParams } from 'react-router';
import { briefFor, factsOf } from '../domain/brief';
import { findingFor, findOrder } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import { AnswerHead, FactRows, Limits } from '../ui/AnswerCard';
import { StatusChip } from '../ui/Chip';
import { useDemo } from '../ui/demo';
import { ORDER_STATUS } from '../ui/labels';
import { Page } from '../ui/Page';
import { WithSources } from '../ui/WithSources';
import { NotFound } from './NotFound';

/* Placeholder with just enough of the follow-up for the review screen to have something to show. */
export function Order() {
  const { id } = useParams();
  const { state, act } = useDemo();
  const navigate = useNavigate();
  const order = findOrder(id);
  if (!order) return <NotFound />;
  const finding = findingFor(order, currentDeliveries(state.dateChanged));
  const followUp = state.followUps[order.id];
  const { question, headline, status, rows } = briefFor(factsOf(finding, followUp?.equipmentTag), ORDER_STATUS[order.status].label);
  const sources = [...new Set(rows.flatMap((r) => r.sources))];
  const orderId = order.id;
  const stage = followUp?.state ?? 'none';
  return (
    <Page key={orderId} title={order.title} chip={<StatusChip status={ORDER_STATUS[order.status]} />}>
      <WithSources sources={sources} initial={sources[0] ?? ''}>
        {(sourcing) => (
          <>
            <section className="card answer">
              <AnswerHead asked={question} headline={headline} status={status} />
              <FactRows rows={rows} {...sourcing} />
              <Limits limits={finding.limits} />
            </section>
            {finding.canFollowUp && (
              <section className="card pad act">
                {(stage === 'none' || stage === 'needs_input') && (order.equipmentTag
                  ? <button className="btn primary" onClick={() => act({ type: 'start', orderId })}>Write the request</button>
                  : <button className="btn primary" onClick={() => { act({ type: 'start', orderId }); act({ type: 'confirm_tag', orderId, tag: 'P-204' }); }}>Confirm P-204</button>)}
                {stage === 'draft' && <button className="btn primary" onClick={() => act({ type: 'submit', orderId })}>Submit for approval</button>}
                {stage === 'submitted' && <button className="btn primary" onClick={() => { act({ type: 'switch_role', role: 'supervisor' }); void navigate('/review'); }}>Continue as Jo</button>}
                {(stage === 'returned' || stage === 'outdated') && <button className="btn primary" onClick={() => act({ type: 'revise', orderId })}>Prepare version {(followUp?.versions.length ?? 0) + 1}</button>}
              </section>
            )}
          </>
        )}
      </WithSources>
    </Page>
  );
}

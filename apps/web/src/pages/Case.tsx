import { Navigate, useParams } from 'react-router';
import { briefFor, factsOf, revisionFacts } from '../domain/brief';
import { casePath, type GuidedCase } from '../domain/cases';
import { findingFor, findOrder } from '../domain/findings';
import { currentDeliveries } from '../domain/records';
import type { DemoState } from '../domain/workflow';
import { useDemo } from '../ui/demo';
import { OtherQuestions } from '../ui/OrderView';
import { guidedCase, otherCases, QuestionView, RULE, RULE_ORDER } from '../ui/QuestionView';
import { NotFound } from './NotFound';
import { DemoOrder } from './Order';

const orderOf = (id: string, state: DemoState) => {
  const order = findOrder(id);
  return order && factsOf(findingFor(order, currentDeliveries(state.dateChanged)), state.followUps[id]?.equipmentTag);
};

/** The result as it is now, so it agrees with the page it leads to. */
const statusNow = (c: GuidedCase, state: DemoState) => {
  const facts = c.orderId ? orderOf(c.orderId, state) : null;
  return facts ? briefFor(facts, '').status : c.status;
};

export function Case() {
  const { id } = useParams();
  const { state } = useDemo();
  const guided = guidedCase(id);
  if (!guided) return <NotFound />;
  if (casePath(guided) !== `/cases/${guided.id}`) return <Navigate to={casePath(guided)} replace />;

  const others = (
    <OtherQuestions
      questions={otherCases(guided.id, '').map((c) => ({ ...c, status: statusNow(c, state) }))}
    />
  );
  if (guided.orderId) return <DemoOrder key={guided.id} id={guided.orderId}>{others}</DemoOrder>;
  const order = orderOf(RULE_ORDER, state);
  return (
    <QuestionView
      key={guided.id}
      guided={guided}
      base=""
      revisions={revisionFacts(RULE.documentId, RULE.clause)}
      order={order && { ...order.order, confirmedTag: order.confirmedTag }}
    >
      {others}
    </QuestionView>
  );
}

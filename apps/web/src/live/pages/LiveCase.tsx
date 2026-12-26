import { Navigate, useParams } from 'react-router';
import type { RevisionFact } from '../../domain/brief';
import { casePath, type GuidedCase } from '../../domain/cases';
import { NotFound } from '../../pages/NotFound';
import { OtherQuestions } from '../../ui/OrderView';
import { guidedCase, otherCases, QuestionView, RULE, RULE_ORDER } from '../../ui/QuestionView';
import { useLoad } from '../live';
import { loadOrder } from '../records';
import { LoadStatus } from '../Status';
import { OrderFromApi } from './LiveOrder';

export function LiveCase() {
  const { id } = useParams();
  const guided = guidedCase(id);
  if (!guided) return <NotFound />;
  if (casePath(guided) !== `/cases/${guided.id}`) return <Navigate to={`/live${casePath(guided)}`} replace />;
  if (!guided.orderId) return <LiveQuestion key={guided.id} guided={guided} />;
  return <OrderFromApi key={guided.id} id={guided.orderId}><Others id={guided.id} /></OrderFromApi>;
}

/** Without results, which the server works out when a question is opened. */
const Others = ({ id }: Pick<GuidedCase, 'id'>) => (
  <OtherQuestions questions={otherCases(id, '/live').map(({ to, question, detail }) => ({ to, question, detail }))} />
);

function LiveQuestion({ guided }: { guided: GuidedCase }) {
  const load = useLoad(`case ${guided.id}`, async (call, signal) => {
    const [document, { facts }] = await Promise.all([
      call('GET /documents/{document_id}', { params: { document_id: RULE.documentId }, signal }),
      loadOrder(call, signal, RULE_ORDER),
    ]);
    const revisions = document.revisions.flatMap((r): RevisionFact[] => {
      const clause = r.clauses.find((c) => c.number === RULE.clause);
      return clause ? [{ ...r, text: clause.text, source: clause.source }] : [];
    });
    return { revisions, order: { ...facts.order, confirmedTag: facts.confirmedTag } };
  });
  return (
    <QuestionView
      guided={guided}
      base="/live"
      revisions={load.data?.revisions ?? null}
      order={load.data?.order ?? null}
      notice={<LoadStatus load={load} />}
    >
      <Others id={guided.id} />
    </QuestionView>
  );
}

import { useParams } from 'react-router';
import { briefFor } from '../../domain/brief';
import { AnswerHead, FactRows, Limits } from '../../ui/AnswerCard';
import { ORDER_STATUS } from '../../ui/labels';
import { Page } from '../../ui/Page';
import { WithSources } from '../../ui/WithSources';
import { useChange, useLoad, useWorkspace } from '../live';
import { loadOrder } from '../records';
import { ChangeProblem, LoadStatus, SwitchTo } from '../Status';

/* Placeholder with just enough of the follow-up for the review screen to have something to show. */
export function LiveOrder() {
  const { id = '' } = useParams();
  const { session, call } = useWorkspace();
  const load = useLoad(`order ${id}`, (c, signal) => loadOrder(c, signal, id));
  const { busy, problem, run } = useChange(load.reload);
  const { data } = load;
  if (!data) return <Page key={id} title={id}><LoadStatus load={load} /></Page>;
  const { detail, followUp, facts } = data;
  const { question, headline, status, rows } = briefFor(facts, ORDER_STATUS[detail.order.status].label);
  const sources = [...new Set(rows.flatMap((r) => r.sources))];
  const params = { order_id: id };
  return (
    <Page key={id} title={detail.order.title}>
      <LoadStatus load={load} />
      <WithSources sources={sources} initial={sources[0] ?? ''}>
        {(sourcing) => (
          <>
            <section className="card answer">
              <AnswerHead asked={question} headline={headline} status={status} />
              <FactRows rows={rows} {...sourcing} />
              <Limits limits={detail.finding.limits} />
            </section>
            {detail.finding.canFollowUp && (
              <section className="card pad act">
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={() => void run(async () => {
                    let { edit } = followUp?.state === 'returned'
                      ? await call('POST /follow-ups/{order_id}/revise', { params, body: { expectedEdit: followUp.edit } })
                      : await call('POST /follow-ups', { body: { orderId: id } });
                    if (!detail.order.equipmentTag && !followUp) {
                      ({ edit } = await call('PATCH /follow-ups/{order_id}', { params, body: { expectedEdit: edit, equipmentTag: 'P-204' } }));
                    }
                    await call('POST /follow-ups/{order_id}/submit', { params, body: { expectedEdit: edit } });
                  })}
                >
                  Submit for approval
                </button>
                <SwitchTo person={session.personas.find((p) => p.role === 'coordinator')}>Continue as Alex</SwitchTo>
                {followUp?.state}
              </section>
            )}
            <ChangeProblem problem={problem} />
          </>
        )}
      </WithSources>
    </Page>
  );
}

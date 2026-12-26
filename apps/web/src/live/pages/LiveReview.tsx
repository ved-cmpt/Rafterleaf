import { Page } from '../../ui/Page';
import { useChange, useLoad, useWorkspace } from '../live';
import { ChangeProblem, LoadStatus, SwitchTo } from '../Status';

/* Placeholder with just enough decisions for the order page to have something to show. */
export function LiveReview() {
  const { session, call } = useWorkspace();
  const load = useLoad('follow-ups', async (c, signal) => (await c('GET /follow-ups', { signal })).items);
  const { busy, problem, run } = useChange(load.reload);
  const decide = (orderId: string, version: number, outcome: 'approved' | 'returned') =>
    void run(() => call('POST /follow-ups/{order_id}/decision', { params: { order_id: orderId }, body: { version, outcome, reason: outcome === 'returned' ? 'Ask which carrier has the kit.' : null } }));
  return (
    <Page title="Review">
      <LoadStatus load={load} />
      <SwitchTo person={session.personas.find((p) => p.role === 'supervisor')}>Continue as Jo</SwitchTo>
      {load.data?.map(({ orderId, versions, state }) => (
        <section key={orderId} className="card pad act">
          <button className="btn" disabled={busy} onClick={() => decide(orderId, versions.length, 'returned')}>Send back</button>
          <button className="btn primary" disabled={busy} onClick={() => decide(orderId, versions.length, 'approved')}>Approve</button>
          {orderId} {state}
        </section>
      ))}
      <ChangeProblem problem={problem} />
    </Page>
  );
}

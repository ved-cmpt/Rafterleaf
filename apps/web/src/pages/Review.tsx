import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { PEOPLE } from '../data/seed';
import { findOrder } from '../domain/findings';
import { latestVersion, MAX_TEXT, type DraftVersion, type FollowUp } from '../domain/workflow';
import { Citation } from '../ui/Citation';
import { useDemo } from '../ui/demo';
import { WithEvidence } from '../ui/Investigation';
import { Page } from '../ui/Page';
import { Changes, VersionSheet } from '../ui/VersionSheet';

const { coordinator, supervisor } = PEOPLE;

function DecisionForm({ orderId, version }: { orderId: string; version: DraftVersion }) {
  const { state, act } = useDemo();
  const [mode, setMode] = useState<'approve' | 'return' | null>(null);
  const [reason, setReason] = useState('');
  const reasonId = useId();
  const panel = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (mode) panel.current?.focus();
  }, [mode]);

  if (state.role !== 'supervisor') {
    return (
      <div className="actions">
        <p className="flag red">{coordinator.name} wrote this follow-up, so {coordinator.name} cannot decide on it.</p>
        <button type="button" className="btn" onClick={() => act({ type: 'switch_role', role: 'supervisor' })}>
          Switch to {supervisor.name}
        </button>
      </div>
    );
  }

  const cancel = <button type="button" className="btn" onClick={() => setMode(null)}>Cancel</button>;
  return (
    <div className="decide">
      {mode === null && (
        <div className="actions">
          <button type="button" className="btn primary" onClick={() => setMode('approve')}>Approve</button>
          <button type="button" className="btn" onClick={() => setMode('return')}>Return with a reason</button>
        </div>
      )}
      {mode === 'approve' && (
        <div className="confirm">
          <h3 ref={panel} tabIndex={-1}>Approve version {version.number}?</h3>
          <p>
            This records one fictional internal follow-up for {version.poNumber} and {version.equipmentTag}. It does not
            contact a supplier or authorize any work.
          </p>
          <div className="actions">
            <button type="button" className="btn primary" onClick={() => act({ type: 'approve', orderId, version: version.number })}>
              Approve version {version.number}
            </button>
            {cancel}
          </div>
        </div>
      )}
      {mode === 'return' && (
        <form
          className="confirm"
          onSubmit={(e) => {
            e.preventDefault();
            act({ type: 'return', orderId, version: version.number, reason });
          }}
        >
          <h3 ref={panel} tabIndex={-1}>Return version {version.number}</h3>
          <label className="field" htmlFor={reasonId}>What should {coordinator.name} change?</label>
          <textarea id={reasonId} rows={3} maxLength={MAX_TEXT} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="actions">
            <button type="submit" className="btn primary">Return version {version.number}</button>
            {cancel}
          </div>
        </form>
      )}
      {state.error && <p className="flag red" role="alert">{state.error}</p>}
    </div>
  );
}

function ReviewItem({ followUp }: { followUp: FollowUp }) {
  const { state, act } = useDemo();
  const heading = useRef<HTMLHeadingElement>(null);
  const lastState = useRef(followUp.state);
  useEffect(() => {
    if (lastState.current === followUp.state) return;
    lastState.current = followUp.state;
    heading.current?.focus();
  }, [followUp.state]);

  const version = latestVersion(followUp);
  const lead = version?.sources[1];
  if (!version || !lead) return null;
  const previous = followUp.versions.at(-2);
  const decision = followUp.decisions.at(-1);
  const { orderId } = followUp;

  return (
    <WithEvidence
      sources={version.sources}
      initial={lead}
      level="h3"
      main={(open, selected) => (
        <section className="follow-up">
          <h2 ref={heading} tabIndex={-1}>
            {followUp.state === 'approved' && `Approved: ${orderId}, version ${version.number}`}
            {(followUp.state === 'returned' || followUp.state === 'draft') && `Returned: ${orderId}, version ${version.number}`}
            {followUp.state === 'submitted' && `${orderId} ${findOrder(orderId)?.title}, version ${version.number}`}
          </h2>
          {followUp.state === 'approved' && (
            <p>Follow-up <strong>{followUp.recordId}</strong> is recorded in this demo. Nobody was contacted and no work was authorized.</p>
          )}
          {(followUp.state === 'returned' || followUp.state === 'draft') && (
            <p className="reason"><strong>Reason:</strong> {decision?.reason}</p>
          )}
          {followUp.state === 'submitted' && <p>Prepared by {coordinator.name}. Check it against the evidence, then decide.</p>}
          <VersionSheet orderId={orderId} version={version} />
          <p className="cites">
            {version.sources.map((key) => <Citation key={key} source={key} open={open} selected={selected} />)}
          </p>
          {previous && <Changes before={previous} after={version} />}
          {followUp.state === 'submitted' && <DecisionForm key={version.number} orderId={orderId} version={version} />}
          {followUp.state === 'approved' && (
            <div className="actions"><Link className="btn primary" to="/history">See the history</Link></div>
          )}
          {followUp.state === 'returned' && (
            <div className="actions">
              <Link
                className="btn primary"
                to={`/orders/${orderId}`}
                onClick={() => {
                  if (state.role !== 'coordinator') act({ type: 'switch_role', role: 'coordinator' });
                }}
              >
                Switch to {coordinator.name} and revise
              </Link>
            </div>
          )}
        </section>
      )}
    />
  );
}

export function Review() {
  const { state } = useDemo();
  const items = Object.values(state.followUps)
    .filter((f) => f.versions.length > 0)
    .sort((a, b) => Number(b.state === 'submitted') - Number(a.state === 'submitted'));
  return (
    <Page title="Review" heading="Supervisor review" intro={`${supervisor.name} decides on follow-ups that ${coordinator.name} submits. The two roles are simulated in your browser.`}>
      {items.length === 0 && (
        <div className="empty">
          <p>Nothing has been submitted yet. Follow-ups start from a work order.</p>
          <Link className="btn primary" to="/orders/WO-1042">Open WO-1042</Link>
        </div>
      )}
      {items.map((f) => <ReviewItem key={f.orderId} followUp={f} />)}
    </Page>
  );
}

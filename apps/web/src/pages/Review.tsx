import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { PEOPLE } from '../data/seed';
import { formatDate } from '../domain/dates';
import { deliveryKey } from '../domain/evidence';
import { findOrder } from '../domain/findings';
import { CHANGED_PO, findDelivery } from '../domain/records';
import { latestVersion, MAX_TEXT, type DraftVersion, type FollowUp } from '../domain/workflow';
import { Citation } from '../ui/Citation';
import { useDemo } from '../ui/demo';
import { WithEvidence } from '../ui/Investigation';
import { Page } from '../ui/Page';
import { Changes, RecordChanges, VersionSheet } from '../ui/VersionSheet';

const { coordinator, supervisor } = PEOPLE;

/** Two failures a visitor can cause on purpose. */
function Simulations({ version, loseReply, onLoseReply }: {
  version: DraftVersion;
  loseReply: boolean;
  onLoseReply: (value: boolean) => void;
}) {
  const { state, act } = useDemo();
  const heading = useRef<HTMLHeadingElement>(null);
  const was = version.delivery.expected;
  const now = findDelivery(CHANGED_PO, true).expected;
  const canChange = version.poNumber === CHANGED_PO && !version.delivery.version && was && now;
  return (
    <section className="simulate" aria-label="Simulations">
      <h3 ref={heading} tabIndex={-1}>Simulate a problem</h3>
      <p>These controls exist only in this demo. Each one causes a problem the review has to catch.</p>
      {canChange && (
        <div>
          <p><strong>The delivery date changes during review.</strong></p>
          {state.dateChanged ? (
            <p>
              Done. {CHANGED_PO} now expects delivery on {formatDate(now)}, but version {version.number} was written for{' '}
              {formatDate(was)}. Approve version {version.number} to see what happens.
            </p>
          ) : (
            <button
              type="button"
              className="btn"
              onClick={() => {
                act({ type: 'change_date' });
                heading.current?.focus();
              }}
            >
              Simulate: move {CHANGED_PO} from {formatDate(was)} to {formatDate(now)}
            </button>
          )}
        </div>
      )}
      <label className="check">
        <input type="checkbox" checked={loseReply} onChange={(e) => onLoseReply(e.target.checked)} />
        <span><strong>Simulate: lose the reply after approval.</strong> The follow-up is saved, but no confirmation comes back.</span>
      </label>
    </section>
  );
}

function DecisionForm({ orderId, version }: { orderId: string; version: DraftVersion }) {
  const { state, act } = useDemo();
  const [mode, setMode] = useState<'approve' | 'return' | null>(null);
  const [reason, setReason] = useState('');
  const [loseReply, setLoseReply] = useState(false);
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
            <button type="button" className="btn primary" onClick={() => act({ type: 'approve', orderId, version: version.number, loseReply })}>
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
      <Simulations version={version} loseReply={loseReply} onLoseReply={setLoseReply} />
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
  const wasReturned = decision?.outcome === 'returned' && decision.version === version.number;
  const { orderId } = followUp;
  const toCoordinator = () => {
    if (state.role !== 'coordinator') act({ type: 'switch_role', role: 'coordinator' });
  };
  const sources =
    followUp.state === 'outdated'
      ? [...version.sources, deliveryKey(findDelivery(version.poNumber, state.dateChanged))]
      : version.sources;

  return (
    <WithEvidence
      sources={sources}
      initial={lead}
      level="h3"
      main={(open, selected) => (
        <section className="follow-up">
          <h2 ref={heading} tabIndex={-1}>
            {followUp.state === 'approved' && `Approved: ${orderId}, version ${version.number}`}
            {(followUp.state === 'returned' || followUp.state === 'draft') &&
              `${wasReturned ? 'Returned' : 'Out of date'}: ${orderId}, version ${version.number}`}
            {followUp.state === 'outdated' && `Not approved: ${orderId}, version ${version.number} is out of date`}
            {followUp.state === 'unconfirmed' && `No reply: ${orderId}, version ${version.number}`}
            {followUp.state === 'submitted' && `${orderId} ${findOrder(orderId)?.title}, version ${version.number}`}
          </h2>
          {followUp.state === 'approved' && (
            <>
              {followUp.attempts > 1 && (
                <p>
                  Attempt {followUp.attempts} found the follow-up from attempt 1 already saved. No second one was created.
                </p>
              )}
              <p>Follow-up <strong>{followUp.recordId}</strong> is recorded in this demo. Nobody was contacted and no work was authorized.</p>
            </>
          )}
          {followUp.state === 'outdated' && (
            <>
              <p className="reason">
                {version.poNumber} changed after {coordinator.name} submitted this version, so the approval was refused.
                {' '}{coordinator.name} has to prepare a new version from the current row.
              </p>
              <RecordChanges version={version} dateChanged={state.dateChanged} />
            </>
          )}
          {followUp.state === 'unconfirmed' && (
            <>
              <p className="reason">
                Version {version.number} was approved, but no reply came back (simulated). The follow-up may or may not be
                saved. Retrying checks for a saved one before it creates anything.
              </p>
              {state.role === 'supervisor' ? (
                <button type="button" className="btn primary" onClick={() => act({ type: 'retry', orderId })}>Retry the save</button>
              ) : (
                <button type="button" className="btn" onClick={() => act({ type: 'switch_role', role: 'supervisor' })}>
                  Switch to {supervisor.name} to retry
                </button>
              )}
            </>
          )}
          {(followUp.state === 'returned' || followUp.state === 'draft') && wasReturned && (
            <p className="reason"><strong>Reason:</strong> {decision.reason}</p>
          )}
          {followUp.state === 'submitted' && <p>Prepared by {coordinator.name}. Check it against the evidence, then decide.</p>}
          <VersionSheet orderId={orderId} version={version} />
          <p className="cites">
            {sources.map((key) => <Citation key={key} source={key} open={open} selected={selected} />)}
          </p>
          {previous && <Changes before={previous} after={version} />}
          {followUp.state === 'submitted' && <DecisionForm key={version.number} orderId={orderId} version={version} />}
          {followUp.state === 'approved' && (
            <div className="actions"><Link className="btn primary" to="/history">See the history</Link></div>
          )}
          {(followUp.state === 'returned' || followUp.state === 'outdated') && (
            <div className="actions">
              <Link
                className="btn primary"
                to={`/orders/${orderId}`}
                onClick={toCoordinator}
              >
                {followUp.state === 'outdated'
                  ? `Switch to ${coordinator.name} and prepare version ${version.number + 1}`
                  : `Switch to ${coordinator.name} and revise`}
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

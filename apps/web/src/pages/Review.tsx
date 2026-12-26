import { useState } from 'react';
import { Link } from 'react-router';
import { PEOPLE } from '../data/seed';
import { CASES } from '../domain/cases';
import { formatDate } from '../domain/dates';
import { deliveryKey } from '../domain/evidence';
import { findOrder } from '../domain/findings';
import { CHANGED_PO, findDelivery } from '../domain/records';
import { latestVersion, recordChanges, type DraftVersion, type FollowUp } from '../domain/workflow';
import { Toggle } from '../ui/AnswerCard';
import { Callout } from '../ui/Chip';
import { useDemo } from '../ui/demo';
import { useFocusOnChange } from '../ui/focus';
import { CircleCheckBig, CircleQuestion, Flask, TriangleAlert } from '../ui/icons';
import { useQuery } from '../ui/query';
import { RecordChanges } from '../ui/Request';
import { Decision, Reason, ReviewCard, ReviewView, type ReviewItem, type ReviewState } from '../ui/ReviewView';

const { coordinator, supervisor } = PEOPLE;
const EXAMPLE = CASES.find((c) => c.id === 'delivery-1042')?.orderId ?? '';

/** Two failures a visitor can cause on purpose. */
function Problems({ version, loseReply, onLoseReply }: {
  version: DraftVersion;
  loseReply: boolean;
  onLoseReply: (value: boolean) => void;
}) {
  const { state, act } = useDemo();
  const heading = useFocusOnChange(String(state.dateChanged));
  const was = version.delivery.expected;
  const now = findDelivery(CHANGED_PO, true).expected;
  const canChange = version.poNumber === CHANGED_PO && !version.delivery.version && was && now;
  return (
    <Toggle icon={Flask} label="Try a problem">
      <div className="review-problems">
        <p>Simulations for this demo only, not on the live server. The review has to catch each one.</p>
        {canChange && (
          <section>
            <h3 ref={heading} tabIndex={-1}>{state.dateChanged ? 'The delivery date changed' : 'Change the delivery date'}</h3>
            {state.dateChanged ? (
              <p>
                {CHANGED_PO} now expects delivery on {formatDate(now)}, but version {version.number} says {formatDate(was)}.
                Approve version {version.number} to see what happens.
              </p>
            ) : (
              <button type="button" className="btn small" onClick={() => act({ type: 'change_date' })}>
                Move {CHANGED_PO} from {formatDate(was)} to {formatDate(now)}
              </button>
            )}
          </section>
        )}
        <label>
          <input type="checkbox" checked={loseReply} onChange={(e) => onLoseReply(e.target.checked)} />
          <span><b>Lose the reply after approval</b><small>The follow-up is saved, but no confirmation comes back.</small></span>
        </label>
      </div>
    </Toggle>
  );
}

function Decide({ orderId, version }: { orderId: string; version: DraftVersion }) {
  const { state, act } = useDemo();
  const [reason, setReason] = useState('');
  const [loseReply, setLoseReply] = useState(false);
  const { number } = version;

  if (state.role !== 'supervisor') {
    return (
      <div className="act">
        <ContinueAsReviewer />
        <p>{coordinator.name} wrote this follow-up, so {coordinator.name} cannot decide on it.</p>
      </div>
    );
  }
  return (
    <Decision
      version={version}
      author={coordinator.name}
      reason={reason}
      onReason={setReason}
      error={state.error}
      onApprove={() => act({ type: 'approve', orderId, version: number, loseReply })}
      onReturn={() => act({ type: 'return', orderId, version: number, reason })}
    >
      <Problems version={version} loseReply={loseReply} onLoseReply={setLoseReply} />
    </Decision>
  );
}

function ContinueAsReviewer() {
  const { act } = useDemo();
  return (
    <button type="button" className="btn primary" onClick={() => act({ type: 'switch_role', role: 'supervisor' })}>
      Continue as {supervisor.name}
    </button>
  );
}

/** What happened to this version, in the words of the demo. */
function Note({ followUp, version, shown }: { followUp: FollowUp; version: DraftVersion; shown: ReviewState }) {
  const { state } = useDemo();
  switch (shown) {
    case 'approved':
      return (
        <Callout tone="green" icon={CircleCheckBig}>
          {followUp.attempts > 1 && (
            <p>Attempt {followUp.attempts} found the follow-up from attempt 1 already saved. No second one was created.</p>
          )}
          <p>Follow-up <strong>{followUp.recordId}</strong> is recorded in this demo. Nobody was contacted and no work was authorized.</p>
        </Callout>
      );
    case 'outdated':
      return (
        <>
          <Callout tone="red" icon={TriangleAlert}>
            <p>
              {version.poNumber} changed after {coordinator.name} submitted this version, so the approval was refused.
              {' '}{coordinator.name} has to prepare a new version from the current row.
            </p>
          </Callout>
          <RecordChanges version={version} dateChanged={state.dateChanged} />
        </>
      );
    case 'unconfirmed':
      return (
        <Callout tone="amber" icon={CircleQuestion}>
          <p>Version {version.number} was approved, but no reply came back (simulated). The follow-up may or may not be saved.</p>
          <p>Retrying checks for a saved one before it creates anything.</p>
        </Callout>
      );
    case 'returned':
      return <Reason>{followUp.decisions.at(-1)?.reason}</Reason>;
    case 'submitted':
      return null;
  }
}

function Next({ followUp, version, shown }: { followUp: FollowUp; version: DraftVersion; shown: ReviewState }) {
  const { state, act } = useDemo();
  const { orderId } = followUp;
  if (followUp.state === 'draft') {
    return (
      <div className="act">
        <Link className="btn" to={`/orders/${orderId}`}>Open {orderId}</Link>
        <p>{coordinator.name} is writing version {version.number + 1}.</p>
      </div>
    );
  }
  switch (shown) {
    case 'submitted':
      return <Decide key={version.number} orderId={orderId} version={version} />;
    case 'approved':
      return <div className="act"><Link className="btn primary" to="/history">See the history</Link></div>;
    case 'unconfirmed':
      return (
        <div className="act">
          {state.role === 'supervisor'
            ? <button type="button" className="btn primary" onClick={() => act({ type: 'retry', orderId })}>Retry the save</button>
            : <><ContinueAsReviewer /><p>Only {supervisor.name} can retry the save.</p></>}
        </div>
      );
    case 'returned':
    case 'outdated':
      return (
        <div className="act">
          <Link
            className="btn primary"
            to={`/orders/${orderId}`}
            onClick={() => {
              if (state.role !== 'coordinator') act({ type: 'switch_role', role: 'coordinator' });
            }}
          >
            Continue as {coordinator.name} and {shown === 'outdated' ? `prepare version ${version.number + 1}` : 'revise'}
          </Link>
        </div>
      );
  }
}

/** A draft for a new version leaves the last one as it was decided. */
function shownState({ state, versions, decisions }: FollowUp): ReviewState {
  if (state !== 'draft' && state !== 'needs_input') return state;
  const last = decisions.at(-1);
  return last?.outcome === 'returned' && last.version === versions.length ? 'returned' : 'outdated';
}

export function Review() {
  const { state } = useDemo();
  const asked = useQuery('order');
  const entries = Object.values(state.followUps).flatMap((followUp) => {
    const version = latestVersion(followUp);
    if (!version) return [];
    const { orderId } = followUp;
    const changes = recordChanges(version, state.dateChanged);
    const item: ReviewItem = {
      orderId,
      state: shownState(followUp),
      version,
      previous: followUp.versions.at(-2) ?? null,
      author: coordinator,
      orderTag: findOrder(orderId)?.equipmentTag ?? null,
      changes,
      changedSources: changes.length > 0 ? [deliveryKey(findDelivery(version.poNumber, state.dateChanged))] : [],
    };
    return [{ item, followUp, version }];
  });
  return (
    <ReviewView
      items={entries.map((e) => e.item)}
      asked={asked}
      roles="The two roles are simulated in your browser."
      example={EXAMPLE}
      people={{ author: coordinator.name, decider: supervisor.name }}
    >
      {(item) => {
        const entry = entries.find((e) => e.item === item);
        if (!entry) return null;
        const { followUp, version } = entry;
        return (
          <ReviewCard
            key={item.orderId}
            item={item}
            canDecide={state.role === 'supervisor'}
            note={<Note followUp={followUp} version={version} shown={item.state} />}
          >
            <Next followUp={followUp} version={version} shown={item.state} />
          </ReviewCard>
        );
      }}
    </ReviewView>
  );
}

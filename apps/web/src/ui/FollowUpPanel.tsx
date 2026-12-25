import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PEOPLE, PROJECT } from '../data/seed';
import { assetKey } from '../domain/evidence';
import { assetsInZone, type Finding } from '../domain/findings';
import { latestVersion, MAX_TEXT, missingFields, recordChanges, type FollowUp } from '../domain/workflow';
import { Citation } from './Citation';
import { useDemo } from './demo';
import type { OpenSource } from './Investigation';
import { Changes, Fields, RecordChanges, VersionSheet } from './VersionSheet';

interface Props {
  finding: Finding;
  open: OpenSource;
  selected: string;
}

function TagChoice({ finding, open, selected, onDone }: Props & { onDone: () => void }) {
  const { act } = useDemo();
  const [tag, setTag] = useState<string | null>(null);
  const { order } = finding;
  const choices = assetsInZone(order.zone);
  return (
    <form
      className="ask"
      onSubmit={(e) => {
        e.preventDefault();
        if (!tag) return;
        act({ type: 'confirm_tag', orderId: order.id, tag });
        onDone();
      }}
    >
      <fieldset>
        <legend>Which equipment tag should I use for the follow-up?</legend>
        <p>
          Zone {order.zone} has {choices.length} assets and no record says which one {order.id} is for. You need to
          confirm it.
        </p>
        {choices.map((asset) => (
          <div key={asset.tag} className="choice">
            <label>
              <input type="radio" name="tag" value={asset.tag} checked={tag === asset.tag} onChange={() => setTag(asset.tag)} />
              <span><strong>{asset.tag}</strong> {asset.description}</span>
            </label>
            <Citation source={assetKey(asset.tag)} open={open} selected={selected} />
          </div>
        ))}
        <p className="hint">For this walkthrough: Alex has checked the pump, and its nameplate reads P-204.</p>
      </fieldset>
      <button type="submit" className="btn primary" disabled={!tag}>{tag ? `Confirm ${tag}` : 'Confirm tag'}</button>
    </form>
  );
}

function DraftForm({ followUp, ...props }: Props & { followUp: FollowUp }) {
  const { state, act } = useDemo();
  const [changing, setChanging] = useState(false);
  const requestId = useId();
  const submitRef = useRef<HTMLButtonElement>(null);
  const { order, delivery, summary } = props.finding;
  const missing = missingFields(followUp);
  const asking = !followUp.equipmentTag || changing;
  const previous = latestVersion(followUp);
  const outdated = previous !== null && recordChanges(previous, state.dateChanged).length > 0;

  return (
    <>
      {asking && (
        <TagChoice
          {...props}
          onDone={() => {
            setChanging(false);
            requestAnimationFrame(() => submitRef.current?.focus());
          }}
        />
      )}
      {previous && outdated && (
        <>
          <RecordChanges version={previous} dateChanged={state.dateChanged} />
          <p>Check that the request matches the new date before you submit it.</p>
        </>
      )}
      <Fields
        rows={[
          ['Project', PROJECT.name],
          ['Work order', order.id],
          ['Purchase order', delivery?.poNumber],
          [
            'Equipment tag',
            followUp.equipmentTag ? (
              <>
                {followUp.equipmentTag}
                {!order.equipmentTag && !changing && (
                  <> <button type="button" className="link" onClick={() => setChanging(true)}>Change tag</button></>
                )}
              </>
            ) : (
              <span className="flag amber">Missing</span>
            ),
          ],
          ['Issue', summary],
        ]}
      />
      <label className="field" htmlFor={requestId}>Request to receiving</label>
      <textarea
        id={requestId}
        rows={4}
        maxLength={MAX_TEXT}
        value={followUp.request}
        onChange={(e) => act({ type: 'edit_request', orderId: order.id, request: e.target.value })}
      />
      {previous && (
        <Changes
          before={previous}
          after={{ number: previous.number + 1, equipmentTag: followUp.equipmentTag ?? '', issue: summary, request: followUp.request }}
        />
      )}
      {state.error && <p className="flag red" role="alert">{state.error}</p>}
      <div className="actions">
        <button
          ref={submitRef}
          type="button"
          className="btn primary"
          disabled={missing.length > 0 || changing}
          onClick={() => act({ type: 'submit', orderId: order.id })}
        >
          Submit version {followUp.versions.length + 1} for review
        </button>
        {missing.length > 0 && <p className="why">To submit, add: {missing.join(', ').toLowerCase()}.</p>}
      </div>
    </>
  );
}

export function FollowUpPanel(props: Props) {
  const { state, act } = useDemo();
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const { order, delivery } = props.finding;
  const followUp = state.followUps[order.id];
  const stage = followUp?.state;
  const editing = stage === 'needs_input' || stage === 'draft';
  const phase = editing ? 'editing' : (stage ?? 'none');
  const lastPhase = useRef(phase);

  // The control that was used disappears when the phase changes, so focus the heading.
  useEffect(() => {
    if (lastPhase.current === phase) return;
    lastPhase.current = phase;
    heading.current?.focus();
  }, [phase]);

  const isCoordinator = state.role === 'coordinator';
  const { coordinator, supervisor } = PEOPLE;
  const version = followUp && latestVersion(followUp);
  const decision = followUp?.decisions.at(-1);

  const toCoordinator = !isCoordinator && (
    <div className="actions">
      <p className="flag red">You are acting as {supervisor.name}. Only {coordinator.name} can prepare follow-ups.</p>
      <button type="button" className="btn" onClick={() => act({ type: 'switch_role', role: 'coordinator' })}>
        Switch to {coordinator.name}
      </button>
    </div>
  );

  return (
    <section className="follow-up">
      <h2 ref={heading} tabIndex={-1}>
        {phase === 'none' && 'Follow up on the delivery'}
        {phase === 'editing' && `Follow-up draft, version ${(followUp?.versions.length ?? 0) + 1}`}
        {phase === 'submitted' && `Version ${version?.number} is waiting for ${supervisor.name}`}
        {phase === 'returned' && `${supervisor.name} returned version ${version?.number}`}
        {phase === 'outdated' && `Version ${version?.number} is out of date`}
        {phase === 'unconfirmed' && `Version ${version?.number} is approved, but the save is not confirmed`}
        {phase === 'approved' && `${supervisor.name} approved version ${version?.number}`}
      </h2>

      {!followUp && (
        <>
          <p>
            Draft a request to receiving about {delivery?.poNumber}. {supervisor.name} has to approve it before it is
            recorded.
          </p>
          {toCoordinator || (
            <button type="button" className="btn primary" onClick={() => act({ type: 'start', orderId: order.id })}>
              Draft a follow-up
            </button>
          )}
        </>
      )}

      {followUp && editing && (isCoordinator ? <DraftForm {...props} followUp={followUp} /> : toCoordinator)}

      {followUp && version && !editing && (
        <>
          {phase === 'returned' && <p className="reason"><strong>Reason:</strong> {decision?.reason}</p>}
          {phase === 'approved' && (
            <p>
              Follow-up <strong>{followUp.recordId}</strong> is recorded in this demo. Nobody was contacted and no work
              was authorized.
            </p>
          )}
          {phase === 'outdated' && (
            <>
              <p>It could not be approved, because a record it relies on changed. Prepare a new version from the current row.</p>
              <RecordChanges version={version} dateChanged={state.dateChanged} />
            </>
          )}
          {phase === 'unconfirmed' && <p>{supervisor.name} has to retry the save on the review page.</p>}
          <VersionSheet orderId={order.id} version={version} />
          <div className="actions">
            {(phase === 'submitted' || phase === 'unconfirmed') && (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  act({ type: 'switch_role', role: 'supervisor' });
                  void navigate('/review');
                }}
              >
                {isCoordinator ? `Switch to ${supervisor.name} and review` : 'Go to review'}
              </button>
            )}
            {phase === 'approved' && <Link className="btn primary" to="/history">See the history</Link>}
            {(phase === 'returned' || phase === 'outdated') && isCoordinator && (
              <button type="button" className="btn primary" onClick={() => act({ type: 'revise', orderId: order.id })}>
                Prepare version {version.number + 1}
              </button>
            )}
          </div>
          {(phase === 'returned' || phase === 'outdated') && toCoordinator}
        </>
      )}
    </section>
  );
}

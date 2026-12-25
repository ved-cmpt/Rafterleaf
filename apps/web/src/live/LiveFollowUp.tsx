import { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { MAX_TEXT } from '../domain/workflow';
import { useFocusOnChange } from '../ui/focus';
import type { OpenSource } from '../ui/Investigation';
import { TagChoice } from '../ui/TagChoice';
import { Changes, Fields, VersionSheet } from '../ui/VersionSheet';
import type { FollowUpOut, OrderDetail, PersonaOut } from './api-types';
import { DeliveryNote } from './DeliveryNote';
import { useChange, useWorkspace } from './live';
import { KeptText, ProblemNote } from './Status';
import { requestField } from './store';

interface Props {
  detail: OrderDetail;
  followUp: FollowUpOut | null;
  reload: () => void;
  open: OpenSource;
  selected: string;
}

const FIELD_NAME: Record<string, string> = { equipmentTag: 'equipment tag', request: 'request', poNumber: 'purchase order' };

export function SwitchTo({ person, children }: { person: PersonaOut | undefined; children: string }) {
  const { switchTo } = useWorkspace();
  const { busy, problem, run } = useChange(() => undefined);
  if (!person) return null;
  return (
    <>
      <button type="button" className="btn" disabled={busy} onClick={() => void run(() => switchTo(person.id))}>{children}</button>
      {problem && problem.kind !== 'expired' && <ProblemNote problem={problem} />}
    </>
  );
}

/** What a failed change means for the visitor's text and for trying again. */
export function ChangeProblem({ problem }: { problem: ReturnType<typeof useChange>['problem'] }) {
  if (!problem || problem.kind === 'expired') return null;
  return (
    <div className="problem" role="alert">
      <p>{problem.message}</p>
      {problem.kind === 'conflict' && <p>The latest version is now on this page. Anything you typed is kept.</p>}
      {(problem.kind === 'no_reply' || problem.kind === 'timeout') && (
        <p>It may or may not have been saved. This page asks the server again, and repeating the step cannot save it twice. Anything you typed is kept.</p>
      )}
      {['offline', 'too_many', 'unavailable', 'unreadable'].includes(problem.kind) && <p>Anything you typed is kept.</p>}
      <p><Link to="/orders">Return to the built-in demo</Link></p>
    </div>
  );
}

function Draft({ detail, followUp, reload, open, selected }: Props & { followUp: FollowUpOut }) {
  const { session, ended, call, texts, keepText } = useWorkspace();
  const { busy, problem, run } = useChange(reload);
  const [changing, setChanging] = useState(false);
  const requestId = useId();
  const submit = useRef<HTMLButtonElement>(null);
  const { order, zoneAssets, finding, delivery } = detail;
  const field = requestField(order.id);
  const text = texts[field] ?? followUp.request;
  const unsaved = text !== followUp.request;
  const params = { order_id: order.id };
  const previous = followUp.versions.at(-1);
  const missing = [...followUp.missing.filter((name) => name !== 'request'), ...(text.trim() ? [] : ['request'])];

  const save = async () => {
    if (!unsaved) return followUp;
    const saved = await call('PATCH /follow-ups/{order_id}', { params, body: { expectedEdit: followUp.edit, request: text } });
    keepText(field, null);
    return saved;
  };

  return (
    <>
      {(!followUp.equipmentTag || changing) && (
        <TagChoice
          orderId={order.id}
          zone={order.zone}
          choices={zoneAssets}
          open={open}
          selected={selected}
          busy={busy || ended}
          onConfirm={(tag) =>
            void run(async () => {
              await call('PATCH /follow-ups/{order_id}', { params, body: { expectedEdit: followUp.edit, equipmentTag: tag } });
              setChanging(false);
              requestAnimationFrame(() => submit.current?.focus());
            })
          }
        />
      )}
      <Fields
        rows={[
          ['Project', session.project.name],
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
          ['Issue', finding.summary],
        ]}
      />
      <label className="field" htmlFor={requestId}>Request to receiving</label>
      <textarea
        id={requestId}
        rows={4}
        maxLength={MAX_TEXT}
        value={text}
        readOnly={busy}
        onChange={(e) => keepText(field, e.target.value === followUp.request ? null : e.target.value)}
      />
      {previous && (
        <Changes
          before={previous}
          after={{ number: previous.number + 1, equipmentTag: followUp.equipmentTag ?? '', issue: finding.summary, request: text }}
        />
      )}
      <ChangeProblem problem={problem} />
      <div className="actions">
        <button
          ref={submit}
          type="button"
          className="btn primary"
          disabled={missing.length > 0 || changing || busy || ended}
          onClick={() =>
            void run(async () => {
              const { edit } = await save();
              await call('POST /follow-ups/{order_id}/submit', { params, body: { expectedEdit: edit } });
            })
          }
        >
          Submit version {followUp.versions.length + 1} for review
        </button>
        {unsaved && (
          <>
            <button type="button" className="btn" disabled={busy || ended} onClick={() => void run(save)}>Save draft</button>
            <button type="button" className="link" disabled={busy} onClick={() => keepText(field, null)}>Undo my changes</button>
          </>
        )}
        {missing.length > 0 && <p className="why">To submit, add: {missing.map((name) => FIELD_NAME[name] ?? name).join(', ')}.</p>}
      </div>
      {busy && <p role="status">Waiting for the live server to answer.</p>}
      {unsaved && !busy && <p className="sub">Your text is not saved on the server yet.</p>}
    </>
  );
}

export function LiveFollowUp(props: Props) {
  const { session, ended, call, switchTo } = useWorkspace();
  const { busy, problem, run } = useChange(props.reload);
  const navigate = useNavigate();
  const { detail: { order, delivery }, followUp } = props;
  const editing = followUp?.state === 'needs_input' || followUp?.state === 'draft';
  const phase = editing ? 'editing' : (followUp?.state ?? 'none');
  const heading = useFocusOnChange(phase);

  const { persona, personas } = session;
  const withRole = (role: PersonaOut['role']) => personas.find((p) => p.role === role);
  const nameOf = (id: string | undefined) => personas.find((p) => p.id === id)?.name ?? 'Someone';
  const coordinator = withRole('coordinator');
  const supervisor = withRole('supervisor');
  const isCoordinator = persona.role === 'coordinator';
  const version = followUp?.versions.at(-1);
  const decision = followUp?.decisions.at(-1);

  const toCoordinator = !isCoordinator && coordinator && (
    <div className="actions">
      <p className="flag red">You are acting as {persona.name}, {persona.role}. Only {coordinator.name} can prepare follow-ups.</p>
      <SwitchTo person={coordinator}>{`Switch to ${coordinator.name}`}</SwitchTo>
    </div>
  );

  return (
    <section className="follow-up">
      <h2 ref={heading} tabIndex={-1}>
        {phase === 'none' && 'Follow up on the delivery'}
        {phase === 'editing' && `Follow-up draft, version ${(followUp?.versions.length ?? 0) + 1}`}
        {phase === 'submitted' && `Version ${version?.number} is waiting for ${supervisor?.name}`}
        {phase === 'returned' && `${nameOf(decision?.decidedBy)} returned version ${version?.number}`}
        {phase === 'approved' && `${nameOf(decision?.decidedBy)} approved version ${version?.number}`}
      </h2>

      {!followUp && (
        <>
          <p>Draft a request to receiving about {delivery?.poNumber}. {supervisor?.name} has to approve it before it is recorded.</p>
          {toCoordinator || (
            <button
              type="button"
              className="btn primary"
              disabled={busy || ended}
              onClick={() => void run(() => call('POST /follow-ups', { body: { orderId: order.id } }))}
            >
              Draft a follow-up
            </button>
          )}
        </>
      )}

      {followUp && editing && (isCoordinator ? <Draft {...props} followUp={followUp} /> : toCoordinator)}

      {followUp && version && !editing && (
        <>
          {phase === 'returned' && <p className="reason"><strong>Reason:</strong> {decision?.reason}</p>}
          {phase === 'approved' && <DeliveryNote followUp={followUp} />}
          <VersionSheet orderId={order.id} version={version} />
          <div className="actions">
            {phase === 'submitted' && supervisor && (
              <button
                type="button"
                className="btn primary"
                disabled={busy || ended}
                onClick={() =>
                  void run(async () => {
                    if (persona.role !== 'supervisor') await switchTo(supervisor.id);
                    void navigate('/live/review');
                  })
                }
              >
                {persona.role === 'supervisor' ? 'Go to review' : `Switch to ${supervisor.name} and review`}
              </button>
            )}
            {phase === 'approved' && <Link className="btn primary" to="/live/history">See the history</Link>}
            {phase === 'returned' && isCoordinator && (
              <button
                type="button"
                className="btn primary"
                disabled={busy || ended}
                onClick={() =>
                  void run(() => call('POST /follow-ups/{order_id}/revise', { params: { order_id: order.id }, body: { expectedEdit: followUp.edit } }))
                }
              >
                Prepare version {version.number + 1}
              </button>
            )}
          </div>
          {phase === 'returned' && toCoordinator}
        </>
      )}
      <ChangeProblem problem={problem} />
      {!(editing && isCoordinator) && <KeptText orderId={order.id} only="request" />}
    </section>
  );
}

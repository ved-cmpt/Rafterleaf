import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { assetWord, type Facts } from '../domain/brief';
import { MAX_TEXT, type DraftVersion, type FollowUp, type Role } from '../domain/workflow';
import { Callout } from './Chip';
import type { Sourcing } from './Citation';
import { useFocusOnChange } from './focus';
import { Check, RotateCcw, Send, TriangleAlert, UserRound } from './icons';
import { Changes, RequestBox } from './Request';
import { TagChoice } from './TagChoice';

/** A follow-up as the demo or the API holds it. */
export interface FollowUpView {
  state: FollowUp['state'];
  equipmentTag: string | null;
  versions: Pick<DraftVersion, 'number' | 'poNumber' | 'equipmentTag' | 'issue' | 'request'>[];
  /** Who sent the last version back, and why. */
  returned: { by: string; reason: string | null } | null;
  recordId: string | null;
}

export interface FollowUpActions {
  /** Also starts the follow-up, if there is none yet. Resolves to false when it was refused. */
  confirm: (tag: string) => unknown;
  start: () => void;
  write: (text: string) => void;
  submit: () => void;
  revise: () => void;
  /** Become the supervisor and open the review page. */
  review: () => void;
  /** Become the coordinator. */
  takeOver: () => void;
}

export interface FollowUpCardProps {
  facts: Facts;
  /** What is wrong with the delivery now, in the words a version keeps. */
  issue: string;
  /** Null until someone starts it. */
  followUp: FollowUpView | null;
  /** The request as it is written now. */
  text: string;
  me: { name: string; role: Role | 'auditor' | 'viewer' };
  coordinator: string;
  supervisor: string;
  sourcing: Sourcing;
  /** Left out in a picture. */
  actions?: FollowUpActions;
  historyPath: string;
  /** A change is on its way to the server. */
  busy?: boolean;
  /** Nothing can be sent, because the workspace ended. */
  blocked?: boolean;
  problem?: ReactNode;
  /** What changed in the records since the last version was sent. */
  recordChanges?: ReactNode;
  /** What an approval did. */
  approvedNote?: ReactNode;
  /** Saving and undoing, where typing alone does not save. */
  unsaved?: ReactNode;
  /** A tag that looks chosen, for a picture of the card. */
  picked?: string;
  children?: ReactNode;
}

const nothing = () => undefined;
const NO_ACTIONS: FollowUpActions = { confirm: nothing, start: nothing, write: nothing, submit: nothing, revise: nothing, review: nothing, takeOver: nothing };

/** The first version needs no number. */
const versionFact = (n: number): [string, ReactNode][] => (n > 1 ? [['Version', n]] : []);

const STEPS = ['Confirm the tag', 'Send the request', 'Supervisor approves'];

function Steps({ now }: { now: number }) {
  return (
    <ol className="follow-steps" aria-label="Steps">
      {STEPS.map((step, i) => (
        <li key={step} className={i < now ? 'done' : undefined} aria-current={i === now ? 'step' : undefined}>
          {i < now && <Check />}
          <span>{step}{i < now && <span className="sr-only">, done</span>}</span>
        </li>
      ))}
    </ol>
  );
}

/** Confirm the tag, send the request, supervisor approves. */
export function FollowUpCard({
  facts, issue, followUp, text, me, coordinator, supervisor, sourcing, actions = NO_ACTIONS, historyPath,
  busy = false, blocked = false, problem, recordChanges, approvedNote, unsaved, picked, children,
}: FollowUpCardProps) {
  const { order, delivery, zoneAssets } = facts;
  const [changing, setChanging] = useState(false);
  const requestId = useId();
  const off = busy || blocked;

  const state = followUp?.state ?? 'none';
  const tag = followUp?.equipmentTag ?? order.equipmentTag;
  const editing = state === 'needs_input' || state === 'draft';
  const asking = (state === 'none' && !tag) || (editing && (!tag || changing));
  const canWrite = me.role === 'coordinator';
  const version = followUp?.versions.at(-1);
  const next = (version?.number ?? 0) + 1;

  const heading = useFocusOnChange(asking ? 'tag' : editing ? 'draft' : state);
  // The button that switches person disappears with the switch, so focus moves to the heading.
  const tookOver = useRef(false);
  useEffect(() => {
    if (!canWrite || !tookOver.current) return;
    tookOver.current = false;
    heading.current?.focus();
  }, [canWrite, heading]);

  const title = () => {
    if (asking) return `Which ${assetWord(zoneAssets)} is this for?`;
    switch (state) {
      case 'submitted':
        return `Waiting for ${supervisor}`;
      case 'returned':
        return `${followUp?.returned?.by ?? supervisor} sent version ${version?.number} back`;
      case 'outdated':
        return `Version ${version?.number} is out of date`;
      case 'unconfirmed':
        return `Version ${version?.number} is approved, but the save is not confirmed`;
      case 'approved':
        return `Follow-up ${followUp?.recordId} is approved`;
      default:
        return delivery?.expected ? 'Ask receiving to confirm the date' : 'Ask receiving for a date';
    }
  };

  const confirm = async (chosen: string) => {
    if ((await actions.confirm(chosen)) !== false) setChanging(false);
  };

  const rework = state === 'returned' || state === 'outdated';
  const waiting = state === 'submitted' || state === 'unconfirmed';
  const writing = state === 'none' || editing || rework;
  const step = asking ? 0 : writing ? 1 : waiting ? 2 : 3;

  return (
    <section className="card order-next follow" aria-label="Follow-up">
      <Steps now={step} />
      <h2 ref={heading} tabIndex={-1}>{title()}</h2>

      {state === 'returned' && (
        <Callout tone="amber" icon={RotateCcw}><p><strong>Reason:</strong> {followUp?.returned?.reason}</p></Callout>
      )}
      {state === 'outdated' && <p>A record it relies on changed after it was sent, so it could not be approved.</p>}
      {state === 'unconfirmed' && <p>{supervisor} has to retry the save on the review page.</p>}
      {state === 'approved' && <div className="follow-note">{approvedNote}</div>}

      {asking && canWrite && (
        <>
          <TagChoice
            orderId={order.id}
            choices={zoneAssets}
            sourcing={sourcing}
            disabled={off}
            keep={editing ? tag : null}
            onKeep={() => setChanging(false)}
            onConfirm={(chosen) => void confirm(chosen)}
            picked={picked}
          />
          {problem}
        </>
      )}

      {!asking && state === 'none' && canWrite && (
        <>
          <p>{order.poNumber} and {tag} are on the order. {supervisor} approves the request before it is recorded.</p>
          {problem}
          <div className="act"><button type="button" className="btn primary" disabled={off} onClick={actions.start}>Write the request</button></div>
        </>
      )}

      {!asking && editing && canWrite && (
        <>
          {recordChanges && <>{recordChanges}<p>Check that the request matches the new date before you send it.</p></>}
          <RequestBox
            facts={[
              ['Purchase order', order.poNumber],
              [
                'Equipment',
                <>
                  {tag}
                  {!order.equipmentTag && <> <button type="button" className="link" disabled={off} onClick={() => setChanging(true)}>Change tag</button></>}
                </>,
              ],
              ['To', 'Receiving'],
              ...versionFact(next),
            ]}
          >
            <label className="field" htmlFor={requestId}>Request to receiving</label>
            <textarea id={requestId} rows={3} maxLength={MAX_TEXT} value={text} readOnly={busy} onChange={(e) => actions.write(e.target.value)} />
          </RequestBox>
          {version && <Changes before={version} after={{ number: next, equipmentTag: tag ?? '', issue, request: text }} />}
          {problem}
          <div className="act">
            <button type="button" className="btn primary" disabled={off || !text.trim()} onClick={actions.submit}><Send />Submit for approval</button>
            {unsaved}
            <p>{text.trim() ? `${supervisor} will review it.` : 'Needed before you can send: request.'}</p>
          </div>
        </>
      )}

      {version && !editing && (
        <>
          {(rework || waiting) && recordChanges}
          <RequestBox facts={[['Purchase order', version.poNumber], ['Equipment', version.equipmentTag], ['To', 'Receiving'], ...versionFact(version.number)]}>
            <p>{version.request}</p>
          </RequestBox>
          {problem}
        </>
      )}

      {waiting && (
        <div className="act">
          <button type="button" className="btn primary" disabled={off} onClick={actions.review}>
            {me.role === 'supervisor' ? 'Go to review' : `Continue as ${supervisor}`}
          </button>
          {state === 'submitted' && me.role !== 'supervisor' && (
            <p>{canWrite ? 'You cannot approve your own request.' : `Only ${supervisor} can decide.`}</p>
          )}
        </div>
      )}
      {rework && canWrite && version && (
        <div className="act"><button type="button" className="btn primary" disabled={off} onClick={actions.revise}>Prepare version {next}</button></div>
      )}
      {state === 'approved' && <div className="act"><Link className="btn" to={historyPath}>See the history</Link></div>}

      {writing && !canWrite && (
        <>
          <Callout tone="amber" icon={UserRound}>
            <p>You are acting as {me.name}, the {me.role}. Only {coordinator} can write the request.</p>
          </Callout>
          <div className="act">
            <button
              type="button"
              className="btn primary"
              disabled={off}
              onClick={() => {
                tookOver.current = true;
                actions.takeOver();
              }}
            >
              Continue as {coordinator}
            </button>
          </div>
          {(editing || !version) && problem}
        </>
      )}
      {busy && <p className="follow-busy" role="status">Waiting for the live server to answer.</p>}
      {children}
    </section>
  );
}

/** Why the built-in demo refused a step. */
export const Refusal = ({ children }: { children: ReactNode }) => (
  <Callout tone="red" icon={TriangleAlert} role="alert"><p>{children}</p></Callout>
);

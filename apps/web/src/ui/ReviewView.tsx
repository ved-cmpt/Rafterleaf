import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { SourceKey } from '../domain/evidence';
import { MAX_TEXT, type DraftVersion, type FollowUp, type RecordChange } from '../domain/workflow';
import { useBase } from './base';
import { Callout, StatusChip, Tile } from './Chip';
import { Citations, type Sourcing } from './Citation';
import { useFocusOnChange } from './focus';
import { Check, CircleCheckBig, CircleX, Inbox, RotateCcw, TriangleAlert } from './icons';
import { FOLLOW_UP_STATUS } from './labels';
import { Page } from './Page';
import { Avatar, type Person } from './Profile';
import { askOf, Changes, RequestBox } from './Request';
import { WithSources } from './WithSources';

/** What the review of one version can look like. */
export type ReviewState = Exclude<FollowUp['state'], 'needs_input' | 'draft'>;

type Version = Pick<DraftVersion, 'number' | 'poNumber' | 'equipmentTag' | 'issue' | 'request' | 'sources'>;

export interface ReviewItem {
  orderId: string;
  state: ReviewState;
  version: Version;
  previous: Version | null;
  author: Pick<Person, 'name' | 'role'>;
  /** The tag on the work order itself. Null when a person had to confirm one. */
  orderTag: string | null;
  /** How the source records differ from the ones in this version. Null when that is not known. */
  changes: RecordChange[] | null;
  /** Rows that replaced a cited one. */
  changedSources?: SourceKey[];
}

const waits = ({ state }: ReviewItem) => state === 'submitted' || state === 'unconfirmed';

function titleOf({ orderId, state, version: { number, issue }, author }: ReviewItem): string {
  const about = `${orderId}, version ${number}`;
  switch (state) {
    case 'submitted':
      return `${author.name} asked receiving ${askOf(issue)}`;
    case 'approved':
      return `Approved: ${about}`;
    case 'returned':
      return `Sent back: ${about}`;
    case 'outdated':
      return `Not approved: ${about} is out of date`;
    case 'unconfirmed':
      return `No reply: ${about}`;
  }
}

interface CheckLine {
  ok: boolean;
  text: string;
  sources: SourceKey[];
}

/** Worked out from the version, the work order and the records each time, never stored. */
function checksOf({ state, version, author, orderTag, changes, changedSources = [] }: ReviewItem): CheckLine[] {
  const { poNumber, equipmentTag, sources, number } = version;
  const from = (sheet: string) => sources.filter((key) => key.includes(`:${sheet}:`));
  const rest = sources.filter((key) => !/:(Orders|Deliveries|Assets):/.test(key));
  const tag = !equipmentTag
    ? { ok: false, text: 'Equipment tag is missing' }
    : !orderTag
      ? { ok: true, text: `Equipment tag was confirmed by ${author.name}` }
      : orderTag === equipmentTag
        ? { ok: true, text: 'Equipment tag matches the work order' }
        : { ok: false, text: `Equipment tag differs from ${orderTag} on the work order` };
  const lines: CheckLine[] = [
    { ok: poNumber !== '', text: poNumber ? 'Purchase order number is there' : 'Purchase order number is missing', sources: from('Deliveries') },
    { ...tag, sources: [...from('Assets'), ...from('Orders')] },
  ];
  if (changes) {
    const same = state === 'approved' ? 'Source records had not changed when it was approved' : 'Source records have not changed';
    lines.push({
      ok: changes.length === 0,
      text: changes.length === 0 ? same : `Source records changed after version ${number}`,
      sources: [...rest, ...changedSources],
    });
  }
  return lines;
}

function Checks({ lines, ...sourcing }: Sourcing & { lines: CheckLine[] }) {
  return (
    <ul className="review-checks" aria-label="Checks">
      {lines.map(({ ok, text, sources }) => (
        <li key={text} className={ok ? undefined : 'failed'}>
          {ok ? <CircleCheckBig /> : <CircleX />}
          <span><span className="sr-only">{ok ? 'Passed: ' : 'Failed: '}</span>{text}</span>
          <Citations sources={sources} {...sourcing} />
        </li>
      ))}
    </ul>
  );
}

/** One version with its checks. `note` says what happened to it, and `children` is what can be done next. */
export function ReviewCard({ item, canDecide, note, children }: {
  item: ReviewItem;
  canDecide: boolean;
  note?: ReactNode;
  children: ReactNode;
}) {
  const { orderId, state, version, previous, author, changedSources = [] } = item;
  const base = useBase();
  const heading = useFocusOnChange(state);
  const decided = useRef(canDecide);
  useEffect(() => {
    if (decided.current === canDecide) return;
    decided.current = canDecide;
    // The button that switched person is gone. A menu that switched person keeps its own focus.
    if (document.activeElement === document.body) heading.current?.focus();
  }, [canDecide, heading]);

  // The delivery is what the request is about, so it opens first.
  const lead = version.sources.find((key) => key.includes(':Deliveries:')) ?? version.sources[0] ?? '';
  const sources = [...new Set([lead, ...version.sources, ...changedSources])];
  return (
    <WithSources sources={sources} initial={lead}>
      {(sourcing) => (
        <section className="card pad review-card">
          <header>
            <Avatar person={author} />
            <div>
              <h2 ref={heading} tabIndex={-1}>{titleOf(item)}</h2>
              <p>
                <Link className="link" to={`${base}/orders/${orderId}`}>{orderId}</Link>
                {state === 'submitted' ? `, version ${version.number}` : `. ${author.name} asked receiving ${askOf(version.issue)}`}
              </p>
            </div>
            <StatusChip status={FOLLOW_UP_STATUS[state]} />
          </header>
          {note}
          <RequestBox facts={[['Purchase order', version.poNumber], ['Equipment', version.equipmentTag], ['Problem', version.issue]]}>
            <p>{version.request}</p>
          </RequestBox>
          <Checks lines={checksOf(item)} {...sourcing} />
          {previous && <Changes before={previous} after={version} />}
          {children}
        </section>
      )}
    </WithSources>
  );
}

/** Approve, or send back with a reason. Both ask once more before anything happens. */
export function Decision({ version, author, busy = false, ended = false, reason, onReason, error, onApprove, onReturn, children }: {
  version: Version;
  author: string;
  busy?: boolean;
  ended?: boolean;
  reason: string;
  onReason: (reason: string) => void;
  /** Why the last try was refused. */
  error: string | null;
  onApprove: () => void;
  onReturn: () => void;
  children?: ReactNode;
}) {
  const [mode, setMode] = useState<'approve' | 'return' | null>(null);
  const reasonId = useId();
  const panel = useRef<HTMLHeadingElement>(null);
  const approve = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  useEffect(() => {
    if (mode) panel.current?.focus();
    else if (back.current) approve.current?.focus();
    back.current = mode !== null;
  }, [mode]);

  const cancel = <button type="button" className="btn" disabled={busy} onClick={() => setMode(null)}>Cancel</button>;
  return (
    <div className="review-decide">
      {mode === null && (
        <div className="act">
          <button ref={approve} type="button" className="btn primary" disabled={ended} onClick={() => setMode('approve')}><Check />Approve</button>
          <button type="button" className="btn" disabled={ended} onClick={() => setMode('return')}>Send back</button>
        </div>
      )}
      {mode === 'approve' && (
        <div className="review-confirm">
          <h3 ref={panel} tabIndex={-1}>Approve version {version.number}?</h3>
          <p>
            This records one fictional internal follow-up for {version.poNumber} and {version.equipmentTag}. It does not
            contact a supplier or authorize any work.
          </p>
          <div className="act">
            <button type="button" className="btn primary" disabled={busy || ended} onClick={onApprove}>Approve version {version.number}</button>
            {cancel}
          </div>
        </div>
      )}
      {mode === 'return' && (
        <form
          className="review-confirm"
          onSubmit={(e) => {
            e.preventDefault();
            onReturn();
          }}
        >
          <h3 ref={panel} tabIndex={-1}>Send version {version.number} back</h3>
          <label className="field" htmlFor={reasonId}>What should {author} change?</label>
          <textarea id={reasonId} rows={3} maxLength={MAX_TEXT} value={reason} readOnly={busy} onChange={(e) => onReason(e.target.value)} />
          <div className="act">
            <button type="submit" className="btn primary" disabled={busy || ended}>Send version {version.number} back</button>
            {cancel}
          </div>
        </form>
      )}
      {error && <Callout tone="red" icon={TriangleAlert} role="alert"><p>{error}</p></Callout>}
      {children}
    </div>
  );
}

/** Why it came back, in the reviewer's own words. */
export const Reason = ({ children }: { children: ReactNode }) => (
  <Callout tone="amber" icon={RotateCcw}><p><strong>Reason:</strong> {children}</p></Callout>
);

/** One follow-up at a time. Those that wait for a decision come first. */
export function ReviewView({ items, asked, notice, roles, example, people, children }: {
  /** Null while they are not known. */
  items: ReviewItem[] | null;
  /** The work order named in the address, if any. */
  asked: string | null;
  notice?: ReactNode;
  /** How the two roles are kept apart here. */
  roles: string;
  /** The work order to try first when nothing was submitted. */
  example: string;
  people: { author: string; decider: string };
  children: (item: ReviewItem) => ReactNode;
}) {
  const base = useBase();
  const waiting = items?.filter(waits).length ?? 0;
  const sub = waiting === 0 ? 'All caught up' : `${waiting} ${waiting === 1 ? 'follow-up is' : 'follow-ups are'} waiting`;
  return (
    <Page title="Review" sub={items && items.length > 0 ? `${sub}. ${roles}` : undefined}>
      {notice}
      {items?.length === 0 && (
        <section className="card empty">
          <Tile tone="green" icon={Inbox} />
          <h2>Nothing is waiting for a decision</h2>
          <p>When {people.author} submits a follow-up, it appears here for {people.decider}.</p>
          <Link className="btn primary" to={`${base}/orders/${example}`}>Open {example}</Link>
        </section>
      )}
      {items && items.length > 0 && <OneAtATime items={items} asked={asked}>{children}</OneAtATime>}
    </Page>
  );
}

function OneAtATime({ items, asked, children }: { items: ReviewItem[]; asked: string | null; children: (item: ReviewItem) => ReactNode }) {
  const sorted = [...items].sort((a, b) => Number(waits(b)) - Number(waits(a)));
  // Kept by order, so a decision does not swap the page to another follow-up.
  const [picked, setPicked] = useState(() => (sorted.find((i) => i.orderId === asked) ?? sorted[0])?.orderId);
  const current = sorted.find((i) => i.orderId === picked) ?? sorted[0];
  return (
    <>
      {sorted.length > 1 && (
        <div className="card tabs review-picker" role="group" aria-label="Follow-ups">
          {sorted.map(({ orderId, state }) => {
            const { icon: IconOf, label } = FOLLOW_UP_STATUS[state];
            return (
              <button key={orderId} type="button" aria-pressed={orderId === current?.orderId} onClick={() => setPicked(orderId)}>
                {orderId}<span><IconOf />{label}</span>
              </button>
            );
          })}
        </div>
      )}
      {current && children(current)}
    </>
  );
}

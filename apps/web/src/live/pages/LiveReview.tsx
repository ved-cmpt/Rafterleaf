import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { formatDate } from '../../domain/dates';
import { MAX_TEXT } from '../../domain/workflow';
import { Citation } from '../../ui/Citation';
import { useFocusOnChange } from '../../ui/focus';
import { WithEvidence } from '../../ui/Investigation';
import { Page } from '../../ui/Page';
import { Changes, VersionSheet, WasNow } from '../../ui/VersionSheet';
import type { ChangeOut, FollowUpOut, VersionOut } from '../api-types';
import { DeliveryNote } from '../DeliveryNote';
import { ChangeProblem, SwitchTo } from '../LiveFollowUp';
import { useChange, useLoad, useWorkspace } from '../live';
import { KeptText, LoadStatus } from '../Status';
import { reasonField } from '../store';

/** "delivery.expected" and "2027-05-26" as "Delivery expected" and "May 26". */
const recordChange = ({ field, submitted, current }: ChangeOut) => {
  const show = (value: string | null) => (value === null ? 'blank' : /^\d{4}-\d\d-\d\d$/.test(value) ? formatDate(value) : value);
  const words = field.replace('.', ' ').replaceAll('_', ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1), was: show(submitted), now: show(current) };
};

function Decide({ followUp, version, reload }: { followUp: FollowUpOut; version: VersionOut; reload: () => void }) {
  const { session, ended, call, texts, keepText } = useWorkspace();
  const { busy, problem, run } = useChange(reload);
  const field = reasonField(followUp.orderId);
  const reason = texts[field] ?? '';
  const [mode, setMode] = useState<'approve' | 'return' | null>(null);
  const [asked, setAsked] = useState(false);
  const reasonId = useId();
  const panel = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (mode) panel.current?.focus();
  }, [mode]);

  const { persona, personas } = session;
  const author = personas.find((p) => p.id === version.submittedBy)?.name ?? 'The author';
  if (!followUp.canDecide) {
    const supervisor = personas.find((p) => p.role === 'supervisor');
    return (
      <div className="actions">
        <p className="flag red">
          {persona.id === version.submittedBy
            ? `${persona.name} wrote this follow-up, so ${persona.name} cannot decide on it.`
            : `${persona.name} is the ${persona.role} and can read this, but not decide on it.`}
        </p>
        {supervisor && <SwitchTo person={supervisor}>{`Switch to ${supervisor.name}`}</SwitchTo>}
      </div>
    );
  }

  const decide = (outcome: 'approved' | 'returned') =>
    run(async () => {
      await call('POST /follow-ups/{order_id}/decision', {
        params: { order_id: followUp.orderId },
        body: { version: version.number, outcome, ...(outcome === 'returned' && { reason: reason.trim() }) },
      });
      if (outcome === 'returned') keepText(field, null);
    });
  const cancel = <button type="button" className="btn" disabled={busy} onClick={() => setMode(null)}>Cancel</button>;

  return (
    <div className="decide">
      {mode === null && (
        <div className="actions">
          <button type="button" className="btn primary" disabled={ended} onClick={() => setMode('approve')}>Approve</button>
          <button type="button" className="btn" disabled={ended} onClick={() => setMode('return')}>Return with a reason</button>
        </div>
      )}
      {mode === 'approve' && (
        <div className="confirm">
          <h3 ref={panel} tabIndex={-1}>Approve version {version.number}?</h3>
          <p>
            This records one fictional internal follow-up for {version.poNumber} and {version.equipmentTag}. It does not contact
            a supplier or authorize any work.
          </p>
          <div className="actions">
            <button type="button" className="btn primary" disabled={busy || ended} onClick={() => void decide('approved')}>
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
            setAsked(!reason.trim());
            if (reason.trim()) void decide('returned');
          }}
        >
          <h3 ref={panel} tabIndex={-1}>Return version {version.number}</h3>
          <label className="field" htmlFor={reasonId}>What should {author} change?</label>
          <textarea
            id={reasonId}
            rows={3}
            maxLength={MAX_TEXT}
            value={reason}
            readOnly={busy}
            onChange={(e) => keepText(field, e.target.value || null)}
          />
          {asked && !reason.trim() && <p className="flag red" role="alert">Give a reason so {author} knows what to change.</p>}
          <div className="actions">
            <button type="submit" className="btn primary" disabled={busy || ended}>Return version {version.number}</button>
            {cancel}
          </div>
        </form>
      )}
      {busy && <p role="status">Waiting for the live server to answer.</p>}
      <ChangeProblem problem={problem} />
    </div>
  );
}

const TITLE: Record<FollowUpOut['state'], string> = {
  needs_input: 'Returned',
  draft: 'Returned',
  returned: 'Returned',
  submitted: 'Waiting for a decision',
  approved: 'Approved',
};

function Item({ followUp, reload }: { followUp: FollowUpOut; reload: () => void }) {
  const { session } = useWorkspace();
  const heading = useFocusOnChange(followUp.state);
  const version = followUp.versions.at(-1);
  const lead = version?.sources[1] ?? version?.sources[0];
  if (!version || !lead) return null;
  const { orderId, state } = followUp;
  const previous = followUp.versions.at(-2);
  const decision = followUp.decisions.find((d) => d.version === version.number);
  const author = session.personas.find((p) => p.id === version.submittedBy);
  return (
    <WithEvidence
      sources={version.sources}
      initial={lead}
      level="h3"
      main={(open, selected) => (
        <section className="follow-up">
          <h2 ref={heading} tabIndex={-1}>{TITLE[state]}: {orderId}, version {version.number}</h2>
          {state === 'submitted' && <p>Prepared by {author?.name}. Check it against the evidence, then decide.</p>}
          {state === 'approved' && <DeliveryNote followUp={followUp} />}
          {decision?.outcome === 'returned' && <p className="reason"><strong>Reason:</strong> {decision.reason}</p>}
          {followUp.evidenceChanges.length > 0 && (
            <>
              <p className="reason">
                A source record changed after this version was submitted, so the server will refuse to approve it. Return it, so
                that {author?.name} can prepare a new version.
              </p>
              <WasNow
                caption={`What changed after version ${version.number} was submitted`}
                field="Record"
                version={version.number}
                changes={followUp.evidenceChanges.map(recordChange)}
              />
            </>
          )}
          <VersionSheet orderId={orderId} version={version} />
          <p className="cites">
            {version.sources.map((key) => <Citation key={key} source={key} open={open} selected={selected} />)}
          </p>
          {previous && <Changes before={previous} after={version} />}
          {state === 'submitted' && <Decide key={version.number} followUp={followUp} version={version} reload={reload} />}
          {state !== 'submitted' && <KeptText orderId={orderId} only="reason" />}
          <div className="actions">
            {state === 'approved' && <Link className="btn primary" to="/live/history">See the history</Link>}
            {state !== 'approved' && <Link className={state === 'submitted' ? undefined : 'btn primary'} to={`/live/orders/${orderId}`}>Open {orderId}</Link>}
          </div>
        </section>
      )}
    />
  );
}

export function LiveReview() {
  const load = useLoad('follow-ups', (call, signal) => call('GET /follow-ups', { signal }));
  const items = load.data?.items
    .filter((f) => f.versions.length > 0)
    .sort((a, b) => Number(b.state === 'submitted') - Number(a.state === 'submitted'));
  return (
    <Page title="Review" heading="Supervisor review" intro="Jo decides on follow-ups that Alex submits. The server checks who is asking every time, and refuses anyone else.">
      <LoadStatus load={load} />
      {items?.length === 0 && (
        <div className="empty">
          <p>Nothing has been submitted in this workspace yet. Follow-ups start from a work order.</p>
          <Link className="btn primary" to="/live/orders/WO-1042">Open WO-1042</Link>
        </div>
      )}
      {items?.map((f) => <Item key={f.orderId} followUp={f} reload={load.reload} />)}
    </Page>
  );
}

import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CASES } from '../../domain/cases';
import { formatDate } from '../../domain/dates';
import { Callout } from '../../ui/Chip';
import { TriangleAlert } from '../../ui/icons';
import { useQuery } from '../../ui/query';
import { WasNow } from '../../ui/Request';
import { Decision, Reason, ReviewCard, ReviewView, type ReviewItem, type ReviewState } from '../../ui/ReviewView';
import type { ChangeOut, FollowUpOut, VersionOut } from '../api-types';
import { DeliveryNote } from '../DeliveryNote';
import { useChange, useLoad, useWorkspace } from '../live';
import { allOrders } from '../records';
import { ChangeProblem, KeptText, LoadStatus, SwitchTo } from '../Status';
import { reasonField } from '../store';

const EXAMPLE = CASES.find((c) => c.id === 'delivery-1042')?.orderId ?? '';

/** "delivery.expected" and "2027-05-26" as "Delivery expected" and "May 26". */
const recordChange = ({ field, submitted, current }: ChangeOut) => {
  const show = (value: string | null) => (value === null ? 'blank' : /^\d{4}-\d\d-\d\d$/.test(value) ? formatDate(value) : value);
  const words = field.replace('.', ' ').replaceAll('_', ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1), was: show(submitted), now: show(current) };
};

interface Entry {
  item: ReviewItem;
  followUp: FollowUpOut;
  version: VersionOut;
}

function Decide({ entry: { item, followUp, version }, loading, reload }: { entry: Entry; loading: boolean; reload: () => void }) {
  const { session: { persona, personas }, ended, call, texts, keepText } = useWorkspace();
  const { busy, problem, run } = useChange(reload);
  const [asked, setAsked] = useState(false);
  const { orderId } = followUp;
  const field = reasonField(orderId);
  const reason = texts[field] ?? '';
  const author = item.author.name;

  if (!followUp.canDecide) {
    // Right after a switch the page still shows the answer for the last person.
    if (loading && persona.role === 'supervisor') return <p className="quiet" role="status">Asking the server what {persona.name} may do.</p>;
    const supervisor = personas.find((p) => p.role === 'supervisor');
    return (
      <div className="act">
        {supervisor && persona.id !== supervisor.id && <SwitchTo primary person={supervisor}>{`Continue as ${supervisor.name}`}</SwitchTo>}
        <p>
          {persona.id === version.submittedBy
            ? `${persona.name} wrote this follow-up, so ${persona.name} cannot decide on it.`
            : `${persona.name} is the ${persona.role} and can read this, but not decide on it.`}
        </p>
      </div>
    );
  }

  const decide = (outcome: 'approved' | 'returned') =>
    void run(async () => {
      await call('POST /follow-ups/{order_id}/decision', {
        params: { order_id: orderId },
        body: { version: version.number, outcome, ...(outcome === 'returned' && { reason: reason.trim() }) },
      });
      if (outcome === 'returned') keepText(field, null);
    });

  return (
    <Decision
      version={version}
      author={author}
      busy={busy}
      ended={ended}
      reason={reason}
      onReason={(text) => keepText(field, text || null)}
      error={asked && !reason.trim() ? `Give a reason so ${author} knows what to change.` : null}
      onApprove={() => decide('approved')}
      onReturn={() => {
        setAsked(!reason.trim());
        if (reason.trim()) decide('returned');
      }}
    >
      {busy && <p className="quiet" role="status">Waiting for the live server to answer.</p>}
      <ChangeProblem problem={problem} />
    </Decision>
  );
}

/** Switches to the author first, because only the author's role can write the next version. */
function Revise({ orderId, author }: { orderId: string; author: string }) {
  const { session: { persona, personas }, ended, switchTo } = useWorkspace();
  const { busy, problem, run } = useChange(() => undefined);
  const navigate = useNavigate();
  const person = personas.find((p) => p.name === author);
  const path = `/live/orders/${orderId}`;
  if (!person || person.id === persona.id) return <div className="act"><Link className="btn primary" to={path}>Open {orderId}</Link></div>;
  return (
    <>
      <div className="act">
        <button
          type="button"
          className="btn primary"
          disabled={busy || ended}
          onClick={() => void run(async () => {
            await switchTo(person.id);
            void navigate(path);
          })}
        >
          Continue as {author} and revise
        </button>
        <Link className="btn" to={path}>Open {orderId}</Link>
      </div>
      <ChangeProblem problem={problem} />
    </>
  );
}

function Note({ entry: { item, followUp, version } }: { entry: Entry }) {
  const reason = followUp.decisions.find((d) => d.version === version.number && d.outcome === 'returned')?.reason;
  return (
    <>
      {followUp.state === 'approved' && <DeliveryNote followUp={followUp} />}
      {reason && <Reason>{reason}</Reason>}
      {item.changes && item.changes.length > 0 && (
        <>
          <Callout tone="red" icon={TriangleAlert}>
            <p>
              A source record changed after this version was submitted, so the server will refuse to approve it.
              {' '}Send it back, so that {item.author.name} can prepare a new version.
            </p>
          </Callout>
          <WasNow
            caption={`What changed after version ${version.number} was submitted`}
            field="Record"
            version={version.number}
            changes={item.changes}
          />
        </>
      )}
    </>
  );
}

/** The server has no draft of a version it already decided on, so only a return leads back to editing. */
const shownState = (state: FollowUpOut['state']): ReviewState => (state === 'needs_input' || state === 'draft' ? 'returned' : state);

export function LiveReview() {
  const { session: { personas } } = useWorkspace();
  const asked = useQuery('order');
  const load = useLoad('review', async (call, signal) => {
    const [followUps, orders] = await Promise.all([call('GET /follow-ups', { signal }), allOrders(call, signal)]);
    return { followUps: followUps.items, orders };
  });
  const nameOf = (role: string) => personas.find((p) => p.role === role)?.name ?? `The ${role}`;
  const entries = load.data?.followUps.flatMap((followUp): Entry[] => {
    const version = followUp.versions.at(-1);
    if (!version) return [];
    const { orderId, state } = followUp;
    return [{
      followUp,
      version,
      item: {
        orderId,
        state: shownState(state),
        version,
        previous: followUp.versions.at(-2) ?? null,
        author: personas.find((p) => p.id === version.submittedBy) ?? { name: nameOf('coordinator'), role: 'coordinator' },
        orderTag: load.data?.orders.find((o) => o.id === orderId)?.equipmentTag ?? null,
        // The server compares records only while a decision is open, and approves only when nothing changed.
        changes: state === 'submitted' ? followUp.evidenceChanges.map(recordChange) : state === 'approved' ? [] : null,
      },
    }];
  });
  return (
    <ReviewView
      items={entries?.map((e) => e.item) ?? null}
      asked={asked}
      notice={<LoadStatus load={load} />}
      roles="The server checks who is asking every time."
      example={EXAMPLE}
      people={{ author: nameOf('coordinator'), decider: nameOf('supervisor') }}
    >
      {(item) => {
        const entry = entries?.find((e) => e.item === item);
        if (!entry) return null;
        const { orderId, state } = entry.followUp;
        return (
          <ReviewCard key={orderId} item={item} canDecide={entry.followUp.canDecide} note={<Note entry={entry} />}>
            {state === 'submitted'
              ? <Decide key={entry.version.number} entry={entry} loading={load.loading} reload={load.reload} />
              : <KeptText orderId={orderId} only="reason" />}
            {state === 'approved' && <div className="act"><Link className="btn primary" to="/live/history">See the history</Link></div>}
            {state !== 'approved' && state !== 'submitted' && <Revise orderId={orderId} author={item.author.name} />}
          </ReviewCard>
        );
      }}
    </ReviewView>
  );
}

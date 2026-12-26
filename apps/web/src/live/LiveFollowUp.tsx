import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formatDate } from '../domain/dates';
import type { Facts } from '../domain/brief';
import type { Sourcing } from '../ui/Citation';
import { FollowUpCard } from '../ui/FollowUpCard';
import { WasNow } from '../ui/Request';
import type { ChangeOut, FollowUpOut, PersonaOut } from './api-types';
import { DeliveryNote } from './DeliveryNote';
import { useChange, useWorkspace } from './live';
import { ChangeProblem, KeptText } from './Status';
import { requestField } from './store';

/** "delivery.expected" and "2027-05-26" as "Delivery expected" and "May 26". */
const recordChange = ({ field, submitted, current }: ChangeOut) => {
  const show = (value: string | null) => (value === null ? 'blank' : /^\d{4}-\d\d-\d\d$/.test(value) ? formatDate(value) : value);
  const words = field.replace('.', ' ').replaceAll('_', ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1), was: show(submitted), now: show(current) };
};

/** The follow-up on the live server. Typed text stays in this tab until the server has it. */
export function LiveFollowUp({ facts, issue, followUp: loaded, reload, sourcing }: {
  facts: Facts;
  issue: string;
  followUp: FollowUpOut | null;
  reload: () => void;
  sourcing: Sourcing;
}) {
  const { session, ended, call, switchTo, texts, keepText } = useWorkspace();
  const { busy, problem, run } = useChange(reload);
  const navigate = useNavigate();
  // What the server last returned, for the time until the page has loaded again: the box does not show
  // older text, and trying again does not start a second follow-up.
  const [reply, setReply] = useState<{ workspace: string; followUp: FollowUpOut } | null>(null);
  const newer = reply?.workspace === session.expiresAt && (!loaded || reply.followUp.edit > loaded.edit);
  const followUp = newer ? reply.followUp : loaded;
  const { persona, personas } = session;
  const withRole = (role: PersonaOut['role']) => personas.find((p) => p.role === role);
  const nameOf = (id: string | undefined) => personas.find((p) => p.id === id)?.name ?? 'Someone';
  const coordinator = withRole('coordinator');
  const supervisor = withRole('supervisor');

  const orderId = facts.order.id;
  const params = { order_id: orderId };
  const field = requestField(orderId);
  const saved = followUp?.request ?? '';
  const text = texts[field] ?? saved;
  const drafting = followUp?.state === 'draft' && persona.role === 'coordinator';
  const unsaved = drafting && text !== saved;
  const version = followUp?.versions.at(-1);
  const decision = followUp?.decisions.at(-1);
  const changes = followUp?.evidenceChanges ?? [];
  const off = busy || ended;

  /** Runs a step on the follow-up that is on this page, as the server last gave it. */
  const on = (step: (current: FollowUpOut) => Promise<unknown>) => () => {
    if (followUp) void run(() => step(followUp));
  };
  const save = async (current: FollowUpOut) => {
    if (text === current.request) return current;
    const now = await call('PATCH /follow-ups/{order_id}', { params, body: { expectedEdit: current.edit, request: text } });
    setReply({ workspace: session.expiresAt, followUp: now });
    keepText(field, null);
    return now;
  };
  const confirm = async (tag: string) => {
    let done = false;
    await run(async () => {
      const current = followUp ?? (await call('POST /follow-ups', { body: { orderId } }));
      try {
        await call('PATCH /follow-ups/{order_id}', { params, body: { expectedEdit: current.edit, equipmentTag: tag } });
      } catch (error) {
        if (!followUp) {
          setReply({ workspace: session.expiresAt, followUp: current });
          reload();
        }
        throw error;
      }
      done = true;
    });
    return done;
  };

  return (
    <FollowUpCard
      facts={facts}
      issue={issue}
      followUp={followUp && {
        ...followUp,
        returned: decision ? { by: nameOf(decision.decidedBy), reason: decision.reason } : null,
      }}
      text={text}
      me={persona}
      coordinator={coordinator?.name ?? 'the coordinator'}
      supervisor={supervisor?.name ?? 'the supervisor'}
      sourcing={sourcing}
      historyPath="/live/history"
      busy={busy}
      blocked={ended}
      actions={{
        confirm,
        start: () => void run(() => call('POST /follow-ups', { body: { orderId } })),
        write: (typed) => keepText(field, typed === saved ? null : typed),
        submit: on(async (current) => {
          const { edit } = await save(current);
          await call('POST /follow-ups/{order_id}/submit', { params, body: { expectedEdit: edit } });
        }),
        revise: on(({ edit }) => call('POST /follow-ups/{order_id}/revise', { params, body: { expectedEdit: edit } })),
        review: () => void run(async () => {
          if (supervisor && persona.role !== 'supervisor') await switchTo(supervisor.id);
          void navigate('/live/review');
        }),
        takeOver: () => {
          if (coordinator) void run(() => switchTo(coordinator.id));
        },
      }}
      problem={<ChangeProblem problem={problem} />}
      recordChanges={version && changes.length > 0 && (
        <>
          <p>A record changed after this was sent. {supervisor?.name} has to send it back before a new version can be written.</p>
          <WasNow
            caption={`What changed after version ${version.number} was sent`}
            field="Record"
            version={version.number}
            changes={changes.map(recordChange)}
          />
        </>
      )}
      approvedNote={followUp && <DeliveryNote followUp={followUp} />}
      unsaved={unsaved && (
        <>
          <button type="button" className="btn" disabled={off} onClick={on(save)}>Save draft</button>
          <button type="button" className="link" disabled={busy} onClick={() => keepText(field, null)}>Undo my changes</button>
        </>
      )}
    >
      {unsaved && !busy && <p className="follow-unsaved">Your text is not saved on the server yet.</p>}
      {!drafting && <KeptText orderId={orderId} only="request" />}
    </FollowUpCard>
  );
}

import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Callout } from '../ui/Chip';
import { Clock, TriangleAlert } from '../ui/icons';
import type { PersonaOut } from './api-types';
import type { Problem } from './client';
import { useChange, useLive, useWorkspace } from './live';
import { reasonField, requestField } from './store';
import { useNow } from './time';

const SLOW_AFTER_S = 4;

/** Shown while the server has not answered the request for a workspace. */
export function Waking() {
  const { wakingSince, cancel } = useLive();
  const now = useNow(1000);
  if (wakingSince === null) return null;
  return (
    <section aria-label="Waiting for the live server">
      <Callout tone="amber" icon={Clock}>
        <p role="status"><strong>Waiting for the live server.</strong> It sleeps when nobody uses it, and waking it can take about a minute.</p>
        <p>{Math.max(0, Math.floor((now - wakingSince) / 1000))} seconds so far. This stops by itself after 90 seconds.</p>
        <div className="act"><button type="button" className="btn small" onClick={cancel}>Cancel</button></div>
      </Callout>
    </section>
  );
}

/** Why something did not work, with a way forward. */
export function ProblemNote({ problem, children }: { problem: Problem; children?: ReactNode }) {
  return (
    <Callout tone="red" icon={TriangleAlert} role="alert">
      <p>{problem.message}</p>
      <div className="act">
        {children}
        <Link className="link" to="/overview">Return to the built-in demo</Link>
      </div>
    </Callout>
  );
}

/** What a failed change means for the visitor's text and for trying again. */
export function ChangeProblem({ problem }: { problem: Problem | null }) {
  if (!problem || problem.kind === 'expired') return null;
  return (
    <Callout tone="red" icon={TriangleAlert} role="alert">
      <p>{problem.message}</p>
      {problem.kind === 'conflict' && <p>The latest version is now on this page. Anything you typed is kept.</p>}
      {(problem.kind === 'no_reply' || problem.kind === 'timeout') && (
        <p>It may or may not have been saved. This page asks the server again, and repeating the step cannot save it twice. Anything you typed is kept.</p>
      )}
      {['offline', 'too_many', 'unavailable', 'unreadable'].includes(problem.kind) && <p>Anything you typed is kept.</p>}
      <p><Link to="/overview">Return to the built-in demo</Link></p>
    </Callout>
  );
}

export function SwitchTo({ person, primary = false, children }: { person: PersonaOut | undefined; primary?: boolean; children: string }) {
  const { switchTo } = useWorkspace();
  const { busy, problem, run } = useChange(() => undefined);
  if (!person) return null;
  return (
    <>
      <button type="button" className={primary ? 'btn primary' : 'btn'} disabled={busy} onClick={() => void run(() => switchTo(person.id))}>{children}</button>
      {problem && problem.kind !== 'expired' && <ProblemNote problem={problem} />}
    </>
  );
}

/** The state of one load: waiting, slow or failed. Renders nothing once the data is on the page. */
export function LoadStatus({ load: { data, loading, problem, reload } }: {
  load: { data: unknown; loading: boolean; problem: Problem | null; reload: () => void };
}) {
  if (loading) return <Waiting first={data === null} />;
  // The shell already says that the workspace ended.
  if (!problem || problem.kind === 'expired') return null;
  return (
    <ProblemNote problem={problem}>
      <button type="button" className="btn small" onClick={reload}>Try again</button>
    </ProblemNote>
  );
}

function Waiting({ first }: { first: boolean }) {
  const [since] = useState(Date.now);
  const slow = (useNow(1000) - since) / 1000 >= SLOW_AFTER_S;
  if (slow) {
    return (
      <Callout tone="amber" icon={Clock} role="status">
        <p>Still waiting for the live server. It may have gone to sleep, and waking it can take about a minute.</p>
        <p><Link to="/overview">Return to the built-in demo</Link></p>
      </Callout>
    );
  }
  return first ? <p className="quiet" role="status">Loading from the live server.</p> : null;
}

const KINDS = [
  { label: 'Request to receiving', field: requestField },
  { label: 'Reason for returning', field: reasonField },
];

/** Text typed in live mode that the server never saved. Shown where its form is gone. */
export function KeptText({ orderId, only }: { orderId?: string; only?: 'request' | 'reason' }) {
  const { texts, keepText } = useLive();
  const [copied, setCopied] = useState<string | null>(null);
  const kept = Object.entries(texts).flatMap(([field, text]) => {
    const [kind, order = ''] = field.split(':');
    const known = KINDS.find((k) => k.field(order) === field);
    if (!text.trim() || !known || (orderId && order !== orderId) || (only && kind !== only)) return [];
    return [{ field, text, label: `${known.label}, ${order}` }];
  });
  if (kept.length === 0) return null;
  return (
    <section className="card pad kept" aria-label="Text that was not saved">
      <h2>Text that was not saved</h2>
      <p>You typed this in a live workspace. The server does not have it, but this tab kept it for you.</p>
      {kept.map(({ field, text, label }) => (
        <div key={field}>
          <label className="field" htmlFor={`kept-${field}`}>{label}</label>
          <textarea id={`kept-${field}`} readOnly rows={3} value={text} />
          <div className="act">
            <button
              type="button"
              className="btn small"
              onClick={() => {
                navigator.clipboard.writeText(text).then(
                  () => setCopied(field),
                  () => (document.getElementById(`kept-${field}`) as HTMLTextAreaElement | null)?.select(),
                );
              }}
            >
              Copy
            </button>
            <button type="button" className="btn small" onClick={() => keepText(field, null)}>Discard</button>
            {copied === field && <span role="status">Copied.</span>}
          </div>
        </div>
      ))}
    </section>
  );
}

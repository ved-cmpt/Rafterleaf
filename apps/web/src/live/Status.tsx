import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Problem } from './client';
import { useLive } from './live';
import { reasonField, requestField } from './store';
import { useNow } from './time';

const SLOW_AFTER_S = 4;

/** Shown while the server has not answered the request for a workspace. */
export function Waking() {
  const { wakingSince, cancel } = useLive();
  const now = useNow(1000);
  if (wakingSince === null) return null;
  return (
    <section className="waking" aria-label="Waiting for the live server">
      <p role="status"><strong>Waiting for the live server.</strong> It sleeps when nobody uses it, and waking it can take about a minute.</p>
      <p>{Math.max(0, Math.floor((now - wakingSince) / 1000))} seconds so far. This stops by itself after 90 seconds.</p>
      <div className="actions">
        <button type="button" className="btn" onClick={cancel}>Cancel</button>
      </div>
    </section>
  );
}

/** Why something did not work, with a way forward. */
export function ProblemNote({ problem, children }: { problem: Problem; children?: ReactNode }) {
  return (
    <div className="problem" role="alert">
      <p>{problem.message}</p>
      <div className="actions">
        {children}
        <Link to="/orders">Return to the built-in demo</Link>
      </div>
    </div>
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
      <button type="button" className="btn" onClick={reload}>Try again</button>
    </ProblemNote>
  );
}

function Waiting({ first }: { first: boolean }) {
  const [since] = useState(Date.now);
  const slow = (useNow(1000) - since) / 1000 >= SLOW_AFTER_S;
  if (slow) {
    return (
      <div className="waking" role="status">
        <p>Still waiting for the live server. It may have gone to sleep, and waking it can take about a minute.</p>
        <p><Link to="/orders">Return to the built-in demo</Link></p>
      </div>
    );
  }
  return first ? <p role="status">Loading from the live server.</p> : null;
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
    <section className="kept" aria-label="Text that was not saved">
      <h2>Text that was not saved</h2>
      <p>You typed this in a live workspace. The server does not have it, but this tab kept it for you.</p>
      {kept.map(({ field, text, label }) => (
        <div key={field}>
          <label className="field" htmlFor={`kept-${field}`}>{label}</label>
          <textarea id={`kept-${field}`} readOnly rows={3} value={text} />
          <div className="actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                navigator.clipboard.writeText(text).then(
                  () => setCopied(field),
                  () => (document.getElementById(`kept-${field}`) as HTMLTextAreaElement | null)?.select(),
                );
              }}
            >
              Copy
            </button>
            <button type="button" className="btn" onClick={() => keepText(field, null)}>Discard</button>
            {copied === field && <span role="status">Copied.</span>}
          </div>
        </div>
      ))}
    </section>
  );
}

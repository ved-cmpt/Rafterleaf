import { useMemo, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { initialState } from '../domain/workflow';
import { labelFromKey } from '../domain/evidence';
import { DemoContext } from '../ui/demo';
import { EvidenceContext } from '../ui/evidence';
import { SkipLink } from '../ui/SkipLink';
import { Wordmark } from '../ui/Wordmark';
import type { SessionOut } from './api-types';
import { LiveSource } from './LiveSource';
import { Problem } from './client';
import { useLive } from './live';
import { ProblemNote, Waking } from './Status';
import { expiresIn, useNow } from './time';

const LIVE_EVIDENCE = { label: labelFromKey, Source: LiveSource };

/** The recorded runs use the built-in records, which must not carry changes made in the demo. */
export function LiveRuns() {
  const demo = useMemo(() => ({ state: initialState(), act: () => undefined }), []);
  return <DemoContext value={demo}><Outlet /></DemoContext>;
}

export function LiveRecords() {
  return <EvidenceContext value={LIVE_EVIDENCE}><Outlet /></EvidenceContext>;
}

function Ended() {
  const { start, leave, wakingSince, startProblem } = useLive();
  const { pathname } = useLocation();
  if (wakingSince !== null) return <Waking />;
  return (
    <section className="problem" role="alert">
      <p><strong>This live workspace has ended.</strong> Workspaces last two hours, and what was saved in it is gone. Anything you typed and did not save is still here.</p>
      {startProblem && <p>{startProblem.message}</p>}
      <div className="actions">
        <button type="button" className="btn primary" onClick={start}>Start a new live workspace</button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const order = /^\/live(\/orders\/.+)$/.exec(pathname);
            leave(order?.[1] ?? '/orders');
          }}
        >
          Return to the built-in demo
        </button>
      </div>
    </section>
  );
}

export function LiveShell() {
  const { session, exitTo } = useLive();
  return session ? <Workspace session={session} /> : <Navigate to={exitTo} replace />;
}

function Workspace({ session }: { session: SessionOut }) {
  const { ended, leave, switchTo } = useLive();
  const now = useNow(30_000);
  const [switching, setSwitching] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const { persona, personas, project } = session;

  const change = async (id: string) => {
    setSwitching(id);
    setProblem(null);
    try {
      await switchTo(id);
    } catch (error) {
      if (error instanceof Problem && error.kind !== 'expired') setProblem(error);
    } finally {
      setSwitching(null);
    }
  };

  return (
    <>
      <SkipLink />
      <header className="bar live">
        <div className="bar-inner">
          <Wordmark />
          <nav aria-label="Live workspace">
            <NavLink to="/live/orders">Work orders</NavLink>
            <NavLink to="/live/report">Report</NavLink>
            <NavLink to="/live/review">Review</NavLink>
            <NavLink to="/live/history">History</NavLink>
            <NavLink to="/live/runs">AI runs</NavLink>
          </nav>
          <fieldset className="roles" disabled={ended || switching !== null}>
            <legend>Acting as</legend>
            {personas.map((p) => (
              <label key={p.id}>
                <input type="radio" name="persona" checked={(switching ?? persona.id) === p.id} onChange={() => void change(p.id)} />
                <span>{p.name}, {p.role}</span>
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            className="btn quiet reset"
            onClick={() => leave('/orders')}
          >
            Leave live server
          </button>
        </div>
      </header>
      <aside className="strip live" aria-label="About this workspace">
        <p className="strip-inner">
          <strong>
            Live server · {ended ? 'this workspace has ended' : `your own workspace, expires ${expiresIn(session.expiresAt, now)}`}
          </strong>
          <span>{project.name}, a fictional project</span>
          <span>No AI model runs here</span>
        </p>
      </aside>
      <p className="sr-only" role="status">{ended ? '' : `Acting as ${persona.name}, ${persona.role}.`}</p>
      <main id="main" tabIndex={-1} className="wrap">
        {ended && <Ended />}
        {problem && (
          <ProblemNote problem={problem}>
            <button type="button" className="btn" onClick={() => setProblem(null)}>Dismiss</button>
          </ProblemNote>
        )}
        <Outlet />
      </main>
    </>
  );
}

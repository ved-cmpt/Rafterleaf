import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { CLOCK_START, PEOPLE, PROJECT } from '../data/seed';
import { formatInstant } from '../domain/dates';
import type { Role } from '../domain/workflow';
import { DEMO_LABEL, RUNS_LABEL } from '../product';
import { useLive } from '../live/live';
import { useNow } from '../live/time';
import { useDemo } from './demo';
import { SkipLink } from './SkipLink';
import { Wordmark } from './Wordmark';

const ROLES: Role[] = ['coordinator', 'supervisor'];

/** Starts, or leads back to, a workspace on the live server. The demo itself never needs one. */
function LiveControl() {
  const { session, ended, wakingSince, startProblem, start, cancel } = useLive();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const now = useNow(1000);
  if (session && !ended) return <Link className="btn quiet" to="/live/orders">Open your live workspace</Link>;
  // The live server page has the same choices in full.
  if (pathname === '/live') return null;
  if (wakingSince !== null) {
    return (
      <>
        <span>Waiting for the live server, {Math.max(0, Math.floor((now - wakingSince) / 1000))} seconds</span>
        <button type="button" className="btn quiet" onClick={cancel}>Cancel</button>
      </>
    );
  }
  if (startProblem) return <Link to="/live">The live server did not start. See why</Link>;
  return (
    <button
      type="button"
      className="btn quiet"
      onClick={() => {
        start();
        void navigate('/live');
      }}
    >
      Use the live server
    </button>
  );
}

export function Shell() {
  const { state, act } = useDemo();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const waiting = Object.values(state.followUps).filter((f) => f.state === 'submitted' || f.state === 'unconfirmed').length;

  return (
    <>
      <SkipLink />
      <header className="bar">
        <div className="bar-inner">
          <Wordmark />
          <nav aria-label="Demo">
            <NavLink to="/orders">Work orders</NavLink>
            <NavLink to="/report">Report</NavLink>
            <NavLink to="/review">Review{waiting > 0 && <span className="count"> {waiting}</span>}</NavLink>
            <NavLink to="/history">History</NavLink>
            <NavLink to="/runs">AI runs</NavLink>
          </nav>
          <fieldset className="roles">
            <legend>Acting as (simulated)</legend>
            {ROLES.map((role) => (
              <label key={role}>
                <input type="radio" name="role" checked={state.role === role} onChange={() => act({ type: 'switch_role', role })} />
                <span>{PEOPLE[role].name}, {role}</span>
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            className="btn quiet reset"
            onClick={() => {
              act({ type: 'reset' });
              void navigate('/orders');
            }}
          >
            Reset demo
          </button>
        </div>
      </header>
      <aside className="strip" aria-label="About this demo">
        <div className="strip-inner">
          <p>
            <strong>{pathname.startsWith('/runs') ? RUNS_LABEL : DEMO_LABEL}</strong>
            <span>{PROJECT.name}, a fictional project</span>
            <span>Simulated clock: {formatInstant(CLOCK_START)}</span>
          </p>
          <div className="strip-live"><LiveControl /></div>
        </div>
      </aside>
      <p className="sr-only" role="status">{state.notice}</p>
      <main id="main" tabIndex={-1} className="wrap">
        <Outlet />
      </main>
    </>
  );
}

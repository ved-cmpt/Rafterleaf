import { NavLink, Outlet, useNavigate } from 'react-router';
import { CLOCK_START, PEOPLE, PROJECT } from '../data/seed';
import { formatInstant } from '../domain/dates';
import type { Role } from '../domain/workflow';
import { DEMO_LABEL } from '../product';
import { useDemo } from './demo';
import { SkipLink } from './SkipLink';
import { Wordmark } from './Wordmark';

const ROLES: Role[] = ['coordinator', 'supervisor'];

export function Shell() {
  const { state, act } = useDemo();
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
        <p>
          <strong>{DEMO_LABEL}</strong>
          <span>{PROJECT.name}, a fictional project</span>
          <span>Simulated clock: {formatInstant(CLOCK_START)}</span>
        </p>
      </aside>
      <p className="sr-only" role="status">{state.notice}</p>
      <main id="main" tabIndex={-1} className="wrap">
        <Outlet />
      </main>
    </>
  );
}

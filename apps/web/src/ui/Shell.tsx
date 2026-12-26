import { Outlet, useLocation, useNavigate } from 'react-router';
import { ORDERS, PEOPLE, TODAY } from '../data/seed';
import { formatFullDate } from '../domain/dates';
import type { DemoState, Role } from '../domain/workflow';
import { useLive } from '../live/live';
import { useNow } from '../live/time';
import { DEMO_LABEL, RUNS_LABEL } from '../product';
import { useDemo } from './demo';
import { Frame, type FrameProps } from './Frame';
import type { DataSourceProps } from './Profile';

const ROLES: Role[] = ['coordinator', 'supervisor'];
const people = ROLES.map((role) => ({ id: role, name: PEOPLE[role].name, role }));

/** What the frame shows for the built-in demo. The landing page uses it for its pictures too. */
export function demoFrame(state: DemoState): Pick<FrameProps, 'base' | 'orderCount' | 'waiting' | 'label' | 'phoneLabel' | 'search' | 'notice' | 'noticeOf'> & {
  people: typeof people;
  current: (typeof people)[number];
} {
  return {
    base: '',
    orderCount: ORDERS.length,
    waiting: Object.values(state.followUps).filter((f) => f.state === 'submitted' || f.state === 'unconfirmed').length,
    label: `${DEMO_LABEL}, ${formatFullDate(TODAY)}`,
    phoneLabel: `Demo with ${DEMO_LABEL.toLowerCase()} and fictional data`,
    search: ORDERS.map((o) => ({ ...o, confirmedTag: state.followUps[o.id]?.equipmentTag })),
    notice: state.notice,
    noticeOf: state,
    people,
    current: { id: state.role, name: PEOPLE[state.role].name, role: state.role },
  };
}

/** Starts, or leads back to, a workspace on the live server. The demo itself never needs one. */
function useLiveSource(): DataSourceProps {
  const { session, ended, wakingSince, startProblem, start, cancel } = useLive();
  const navigate = useNavigate();
  const now = useNow(1000);
  if (session && !ended) return { live: false, name: 'Demo data', action: { label: 'Open live', to: '/live/overview' } };
  if (wakingSince !== null) {
    return { live: false, name: `Waking server, ${Math.max(0, Math.floor((now - wakingSince) / 1000))} s`, action: { label: 'Cancel', run: cancel } };
  }
  if (startProblem) return { live: false, name: 'Live did not start', action: { label: 'See why', to: '/live' } };
  return {
    live: false,
    name: 'Demo data',
    action: {
      label: 'Go live',
      run: () => {
        start();
        void navigate('/live');
      },
    },
  };
}

export function Shell() {
  const { state, act } = useDemo();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const source = useLiveSource();
  const { people: everyone, current, ...frame } = demoFrame(state);
  const recorded = pathname.startsWith('/runs');
  return (
    <Frame
      {...frame}
      {...(recorded && { label: RUNS_LABEL, phoneLabel: RUNS_LABEL })}
      at={pathname}
      source={source}
      profile={{
        people: everyone,
        current,
        onSwitch: (role) => act({ type: 'switch_role', role: role as Role }),
        action: {
          label: 'Reset demo',
          run: () => {
            act({ type: 'reset' });
            void navigate('/overview');
          },
        },
      }}
    >
      <Outlet />
    </Frame>
  );
}

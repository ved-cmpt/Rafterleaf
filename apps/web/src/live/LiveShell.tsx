import { useMemo, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { initialState } from '../domain/workflow';
import { RUNS_LABEL } from '../product';
import { Callout } from '../ui/Chip';
import { DemoContext } from '../ui/demo';
import { EvidenceContext } from '../ui/evidence';
import { Frame } from '../ui/Frame';
import { Clock, X } from '../ui/icons';
import { headFromKey } from '../ui/sources';
import type { SessionOut } from './api-types';
import { LiveSource } from './LiveSource';
import { Problem } from './client';
import { useLive, useLoad } from './live';
import { allOrders } from './records';
import { ProblemNote, Waking } from './Status';
import { expiresIn, useNow } from './time';

const LIVE_EVIDENCE = { head: headFromKey, Source: LiveSource };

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
    <Callout tone="amber" icon={Clock} role="alert">
      <p><strong>This live workspace has ended.</strong> Workspaces last two hours, and what was saved in it is gone. Anything you typed and did not save is still here.</p>
      {startProblem && <p>{startProblem.message}</p>}
      <div className="act">
        <button type="button" className="btn small" onClick={start}>Start a new live workspace</button>
        <button
          type="button"
          className="btn small"
          onClick={() => {
            const order = /^\/live(\/orders\/.+)$/.exec(pathname);
            leave(order?.[1] ?? '/overview');
          }}
        >
          Return to the built-in demo
        </button>
      </div>
    </Callout>
  );
}

export function LiveShell() {
  const { session, exitTo } = useLive();
  return session ? <Workspace session={session} /> : <Navigate to={exitTo} replace />;
}

function Workspace({ session }: { session: SessionOut }) {
  const { ended, leave, switchTo, changes } = useLive();
  const { pathname } = useLocation();
  const now = useNow(30_000);
  const [switching, setSwitching] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const { persona, personas } = session;

  // Pages report their own problems, so a failure here only leaves the counts and the search empty.
  const orders = useLoad('search', (call, signal) => allOrders(call, signal)).data;
  const followUps = useLoad('waiting', async (call, signal) => (await call('GET /follow-ups', { signal })).items, `${pathname} ${changes}`).data;

  const change = async (id: string) => {
    setSwitching(true);
    setProblem(null);
    try {
      await switchTo(id);
    } catch (error) {
      if (error instanceof Problem && error.kind !== 'expired') setProblem(error);
    } finally {
      setSwitching(false);
    }
  };

  const at = pathname.replace(/^\/live/, '');
  const label = at.startsWith('/runs')
    ? RUNS_LABEL
    : ended ? 'Live server, this workspace has ended' : `Live server, expires ${expiresIn(session.expiresAt, now)}`;
  return (
    <Frame
      at={at}
      base="/live"
      orderCount={orders?.length ?? null}
      waiting={followUps?.filter((f) => f.state === 'submitted').length ?? 0}
      label={label}
      source={{ live: true, name: 'Live server', action: { label: 'Leave', run: () => leave('/overview') } }}
      profile={{
        people: personas,
        current: persona,
        busy: ended || switching,
        onSwitch: (id) => void change(id),
        action: { label: 'Leave live server', icon: X, run: () => leave('/overview') },
      }}
      search={orders && orders.map((o) => ({ ...o, confirmedTag: o.equipmentTag ? null : followUps?.find((f) => f.orderId === o.id)?.equipmentTag }))}
      notice={ended ? null : `Now acting as ${persona.name}, ${persona.role}.`}
      noticeOf={persona.id}
    >
      {ended && <Ended />}
      {problem && (
        <ProblemNote problem={problem}>
          <button type="button" className="btn small" onClick={() => setProblem(null)}>Dismiss</button>
        </ProblemNote>
      )}
      <Outlet />
    </Frame>
  );
}

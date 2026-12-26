import { Fragment } from 'react';
import { Link } from 'react-router';
import type { Tone } from '../domain/brief';
import { CASES } from '../domain/cases';
import type { HistoryEvent } from '../domain/workflow';
import { Callout } from '../ui/Chip';
import { useDemo } from '../ui/demo';
import { HistoryView } from '../ui/HistoryView';
import { Check, CircleCheckBig, CircleQuestion, CircleX, Clock, Database, Flask, PenLine, RotateCcw, Send, Tag, type Icon } from '../ui/icons';
import { Page } from '../ui/Page';

const EXAMPLE = CASES.find((c) => c.id === 'delivery-1042')?.orderId ?? '';

/* An event holds words only, so its kind is read from how the action starts. */
const KINDS: [start: RegExp, tone: Tone, icon: Icon][] = [
  [/^Loaded/, 'grey', Database],
  [/^Simulated/, 'amber', Flask],
  [/^Started/, 'grey', PenLine],
  [/^Confirmed/, 'green', Tag],
  [/^Submitted/, 'blue', Send],
  [/^Returned/, 'amber', RotateCcw],
  [/^Could not/, 'red', CircleX],
  [/^(Approved|Retried)/, 'green', Check],
];

function lookOf({ action, detail }: HistoryEvent): { tone: Tone; icon: Icon } {
  if (detail?.includes('no reply came back')) return { tone: 'amber', icon: CircleQuestion };
  const [, tone, icon] = KINDS.find(([start]) => start.test(action)) ?? [null, 'grey' as const, Clock];
  return { tone, icon };
}

export function History() {
  const { state } = useDemo();
  const records = Object.values(state.followUps).filter((f) => f.recordId);
  return (
    <Page title="History" sub="Steps are only added here, never edited. A reset or a reload clears this demo.">
      {records.length > 0 && (
        <Callout tone="green" icon={CircleCheckBig}>
          <p>
            Recorded follow-ups:{' '}
            {records.map((f, i) => (
              <Fragment key={f.orderId}>{i > 0 && ', '}<span className="history-record">{f.recordId} for {f.orderId}</span></Fragment>
            ))}.
          </p>
        </Callout>
      )}
      <HistoryView
        steps={state.history.map((e) => ({ ...e, ...lookOf(e), did: e.action.charAt(0).toLowerCase() + e.action.slice(1) }))}
      >
        {state.history.length < 2 && <Link className="btn primary history-start" to={`/orders/${EXAMPLE}`}>Work through {EXAMPLE}</Link>}
      </HistoryView>
    </Page>
  );
}

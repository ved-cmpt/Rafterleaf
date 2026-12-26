import { repairOf, type RecordedRun, type RunStep } from '../domain/runs';
import { Toggle } from './AnswerCard';
import { Callout, Chip, Tile } from './Chip';
import { Citations, type Sourcing } from './Citation';
import { Bot, ClipboardList, TriangleAlert, X } from './icons';
import { RESULT, STEP, STEP_TYPE, timeOf } from './runs';

const COLUMNS = ['Step', 'Type', 'Result', 'Time', 'Sources'];
const number = new Intl.NumberFormat('en-CA');

/** Every step under its exact name, with its exact time and sources. */
function StepLog({ run, ...sourcing }: Sourcing & { run: RecordedRun }) {
  const repair = repairOf(run);
  return (
    <Toggle icon={ClipboardList} label="Exact step log">
      {/* Phones show each row as a block, which would drop the table roles. */}
      <table className="runs-log" role="table" aria-label="Steps of this run">
        <thead role="rowgroup">
          <tr role="row">{COLUMNS.map((c) => <th key={c} scope="col" role="columnheader">{c}</th>)}</tr>
        </thead>
        <tbody role="rowgroup">
          {run.steps.map((s) => (
            <tr key={s.n} role="row">
              <th scope="row" role="rowheader">
                {s.n}. <code>{s.name}</code>
                <small>{STEP[s.name]?.does}{s.n === repair?.rewrite && ', second try'}</small>
              </th>
              <td role="cell" data-label="Type">{STEP_TYPE[s.kind]}</td>
              <td role="cell" data-label="Result">{s.outcome === 'ok' ? RESULT.ok : <Chip tone="red" icon={X}>{RESULT[s.outcome]}</Chip>}</td>
              <td role="cell" data-label="Time">{number.format(s.ms)} ms</td>
              <td role="cell" data-label="Sources">{s.sources.length === 0 ? 'None' : <Citations sources={s.sources} {...sourcing} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Toggle>
  );
}

function titleOf(step: RunStep, title: string, second: boolean) {
  if (step.outcome === 'ok') return second ? `${title} again` : title;
  return step.kind === 'validation' ? 'Checker rejected the draft' : `${title}: ${RESULT[step.outcome].toLowerCase()}`;
}

export function RunSteps({ run, ...sourcing }: Sourcing & { run: RecordedRun }) {
  const repair = repairOf(run);
  const longest = Math.max(...run.steps.map((s) => s.ms), 1);
  return (
    <section className="card">
      <div className="card-head runs-head"><h2>How the agent got there</h2><span className="end">{timeOf(run.durationMs)} in total</span></div>
      <ol className="runs-steps">
        {run.steps.map((step) => {
          const { icon, tone, title, by } = STEP[step.name] ?? { icon: Bot, tone: 'grey', title: step.name, by: STEP_TYPE[step.kind] };
          const ok = step.outcome === 'ok';
          return (
            <li key={step.n}>
              <Tile tone={ok ? tone : 'red'} icon={ok ? icon : X} mid />
              <div><b>{titleOf(step, title, step.n === repair?.rewrite)}</b><small>{by}</small></div>
              <div className={`runs-bar ${ok ? tone : 'failed'}`} aria-hidden="true"><i style={{ width: `${(step.ms / longest) * 100}%` }} /></div>
              <span className="runs-time">{timeOf(step.ms)}</span>
            </li>
          );
        })}
      </ol>
      {repair && (
        <div className="runs-repair">
          <Callout tone="red" icon={TriangleAlert}>
            <p>
              <strong>The first draft failed the check.</strong> The model wrote it again, and the second draft passed. The saved
              file does not say what was wrong with the first.
            </p>
          </Callout>
        </div>
      )}
      <StepLog run={run} {...sourcing} />
    </section>
  );
}

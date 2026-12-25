import { COMPARISON, type Half, type Summary } from 'virtual:comparison';
import { Link } from 'react-router';
import { repairOf, runPath, RUNS } from '../domain/runs';
import { useBase } from '../ui/base';
import { CASE_STATUS_LABEL } from '../ui/labels';
import { Page } from '../ui/Page';
import { recordedOn, secondsOf } from '../ui/runs';

const COLUMNS = ['Question', 'Status', 'Model and prompt', 'Recorded', 'Time taken'];

const JOBS = [
  ['Python code', 'Reads the records. Decides dates, gaps, current revisions, statuses and permissions.'],
  ['The model', 'Picks the kind of question and words the answer. It cannot change a record or approve anything.'],
  ['The checker', 'Compares every claim with the records it cites. An answer that does not match goes back once, and is withheld if it fails again.'],
  ['A person', 'Confirms the equipment tag, settles conflicting instructions and decides on every follow-up.'],
];

const MEASURES: { label: string; value: (s: Summary) => string }[] = [
  { label: 'Cases with the right status', value: (s) => `${s.statusCorrect} of ${s.cases}` },
  { label: 'Expected facts shown', value: (s) => `${s.factsShown} of ${s.factsExpected}` },
  { label: 'First-draft claims that passed the checks', value: (s) => `${s.firstDraftClaimsSupported} of ${s.firstDraftClaims}` },
  { label: 'Missing details handled', value: (s) => `${s.missingHandled} of ${s.missingCases}` },
  { label: 'Passed without a repair', value: (s) => `${s.passedFirstTime} of ${s.cases}` },
  { label: 'Answers withheld', value: (s) => String(s.withheld) },
  { label: 'Median time for an answer', value: (s) => `${Math.round(s.secondsMedian)} s` },
];

const HALF: Record<Half['split'], string> = { development: 'Development cases', holdout: 'Held-back cases' };

function Results({ half }: { half: Half }) {
  return (
    <div>
      <table className="results">
        <caption>{HALF[half.split]}</caption>
        <thead>
          <tr><th scope="col">Measure</th><th scope="col">Prompt v1</th><th scope="col">Prompt v2</th></tr>
        </thead>
        <tbody>
          {MEASURES.map(({ label, value }) => (
            <tr key={label}><th scope="row">{label}</th><td>{value(half.summary.v1)}</td><td>{value(half.summary.v2)}</td></tr>
          ))}
        </tbody>
      </table>
      <p><a href={half.workflowRunUrl}>GitHub run for the {HALF[half.split].toLowerCase()}</a></p>
    </div>
  );
}

function Comparison() {
  const [development, holdout] = COMPARISON;
  const { v1, v2 } = holdout.summary;
  return (
    <section className="run-section">
      <h2>Which prompt was kept</h2>
      <p>
        Two versions of the answer prompt were run on {development.summary.v1.cases + v1.cases} fictional cases with the same
        model, {holdout.model}. The system was tuned on the development cases. The held-back cases were run once, after both
        prompts were final.
      </p>
      <div className="halves">
        <Results half={development} />
        <Results half={holdout} />
      </div>
      <p>
        <strong>Version 1, the shorter prompt, was kept.</strong> On the held-back cases it got {v1.statusCorrect} of {v1.cases}{' '}
        statuses right and version 2 got {v2.statusCorrect} of {v2.cases}. That small gap shows that the extra instructions did not help
        here, not that version 1 is better in general. The scores come from automatic checks, and times can only be compared
        inside one run.
      </p>
    </section>
  );
}

export function Runs() {
  const base = useBase();
  return (
    <Page
      title="AI runs"
      intro="Real answers from a small open model to the four guided questions, saved exactly as they came out."
    >
      <p className="notice">
        <strong>Recorded runs.</strong> They were made earlier on GitHub, not live. No model runs when you open these pages.
      </p>
      <table className="orders" role="table" aria-label="Recorded runs">
        <thead role="rowgroup">
          <tr role="row">{COLUMNS.map((c) => <th key={c} scope="col" role="columnheader">{c}</th>)}</tr>
        </thead>
        <tbody role="rowgroup">
          {RUNS.map((run) => (
            <tr key={run.runId} role="row">
              <th scope="row" role="rowheader"><Link to={`${base}${runPath(run.caseId)}`}>{run.question}</Link></th>
              <td role="cell" data-label="Status">
                <span className={run.status === 'answered' ? 'flag green' : 'flag amber'}>{CASE_STATUS_LABEL[run.status]}</span>
                {repairOf(run) && <span className="sub">After one failed check and a repair</span>}
              </td>
              <td role="cell" data-label="Model, prompt">{run.model.name}, {run.promptVersion}</td>
              <td role="cell" data-label="Recorded">{recordedOn(run)}</td>
              <td role="cell" data-label="Time taken"><span className="nowrap">{secondsOf(run.durationMs)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="run-section">
        <h2>Who does what</h2>
        <dl className="fields jobs">
          {JOBS.map(([who, what]) => <div key={who}><dt>{who}</dt><dd>{what}</dd></div>)}
        </dl>
      </section>
      <Comparison />
    </Page>
  );
}

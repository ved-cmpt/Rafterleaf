import { COMPARISON, type Half, type Summary } from 'virtual:comparison';
import { Toggle } from './AnswerCard';
import { Tile } from './Chip';
import { Check, CircleQuestion, SheetIcon } from './icons';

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
      <table className="runs-scores">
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

export function PromptComparison() {
  const [development, holdout] = COMPARISON;
  const { v1, v2 } = holdout.summary;
  return (
    <section className="card">
      <div className="card-head runs-head"><h2>Which prompt was kept</h2></div>
      <div className="runs-kept">
        <Tile tone="green" icon={Check} mid />
        <div>
          <b>Version 1, the shorter prompt, was kept.</b>
          <span>
            On the held-back cases it got {v1.statusCorrect} of {v1.cases} statuses right, and version 2 got {v2.statusCorrect} of {v2.cases}.
          </span>
        </div>
      </div>
      <Toggle icon={SheetIcon} label="All the scores">
        <div className="runs-halves"><Results half={development} /><Results half={holdout} /></div>
      </Toggle>
      <Toggle icon={CircleQuestion} label="How they were compared">
        <ul>
          <li>
            Both prompts were run on {development.summary.v1.cases + v1.cases} fictional cases with the same model, {holdout.model}. The
            system was tuned on the development cases.
          </li>
          <li>The held-back cases were run once, after both prompts were final.</li>
          <li>The gap is small. It shows that the extra instructions did not help here, not that version 1 is better in general.</li>
          <li>The scores come from automatic checks. Times can only be compared inside one run.</li>
        </ul>
      </Toggle>
    </section>
  );
}

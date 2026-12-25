import { Link, useParams } from 'react-router';
import { casePath, CASES } from '../domain/cases';
import { repairOf, RUNS, type RecordedRun } from '../domain/runs';
import { SOURCE_URL } from '../product';
import { useBase } from '../ui/base';
import { Answer, claimSources, WithEvidence, type OpenSource } from '../ui/Investigation';
import { Citation } from '../ui/Citation';
import { Page } from '../ui/Page';
import { MISSING_LABEL, recordedOn, secondsOf, STEP_DOES, STEP_TYPE } from '../ui/runs';
import { Fields } from '../ui/VersionSheet';
import { NotFound } from './NotFound';

const COLUMNS = ['Step', 'Type', 'Result', 'Time', 'Sources'];
const RESULT = { ok: 'OK', failed: 'Failed', refused: 'Refused' };
const number = new Intl.NumberFormat('en-CA');

function Steps({ run, open, selected }: { run: RecordedRun; open: OpenSource; selected: string }) {
  const repair = repairOf(run);
  return (
    <section className="run-section">
      <h2>What happened, step by step</h2>
      {repair && (
        <p className="reason">
          <strong>The first answer failed the check.</strong> The checker rejected it at step {repair.failedCheck}, the model wrote
          it again at step {repair.rewrite}, and the second answer passed at step {repair.passedCheck}. The saved file does not say
          which part of the first answer was wrong.
        </p>
      )}
      <table className="orders steps-table" role="table" aria-label="Steps of this run">
        <thead role="rowgroup">
          <tr role="row">{COLUMNS.map((c) => <th key={c} scope="col" role="columnheader">{c}</th>)}</tr>
        </thead>
        <tbody role="rowgroup">
          {run.steps.map((s) => (
            <tr key={s.n} role="row">
              <th scope="row" role="rowheader">
                {s.n}. <code>{s.name}</code>
                <span className="sub">{STEP_DOES[s.name]}{s.n === repair?.rewrite && ', second try'}</span>
              </th>
              <td role="cell" data-label="Type">{STEP_TYPE[s.kind]}</td>
              <td role="cell" data-label="Result">
                <span className={s.outcome === 'ok' ? undefined : 'flag red'}>{RESULT[s.outcome]}</span>
              </td>
              <td role="cell" data-label="Time"><span className="nowrap">{number.format(s.ms)} ms</span></td>
              <td role="cell" data-label="Sources">
                {s.sources.length === 0 ? 'None' : (
                  <span className="cites">
                    {s.sources.map((key) => <Citation key={key} source={key} open={open} selected={selected} />)}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Run() {
  const { id } = useParams();
  const base = useBase();
  const run = RUNS.find((r) => r.caseId === id);
  const guided = CASES.find((c) => c.id === id);
  if (!run || !guided) return <NotFound />;
  const sources = claimSources(run.claims);
  const [lead] = sources;
  if (!lead) throw new Error(`${run.runId} has no sources`);

  return (
    <Page
      key={run.runId}
      title={run.question}
      intro={
        <>
          AI run from {recordedOn(run)}. <Link to={`${base}/runs`}>All AI runs</Link>
          <span className="case-link">The same question answered by fixed rules: <Link to={casePath(guided)}>guided case in the built-in demo</Link></span>
        </>
      }
    >
      <p className="notice">
        <strong>Recorded run.</strong> The model {run.model.name} wrote this earlier on GitHub. It is not live, and the text is
        shown as it was saved.
      </p>
      <WithEvidence
        sources={sources}
        initial={lead}
        main={(open, selected) => (
          <Answer
            heading="What the model answered"
            status={run.status}
            claims={run.claims}
            limits={run.missingFields.map((name) => MISSING_LABEL[name] ?? name)}
            limitsTitle="What it found missing"
            open={open}
            selected={selected}
          />
        )}
        extra={(open, selected) => (
          <>
            <section className="next">
              <h2>Its follow-up question</h2>
              <p>{run.followUpQuestion ?? 'It asked nothing.'}</p>
            </section>
            <Steps run={run} open={open} selected={selected} />
          </>
        )}
      />
      <section className="run-section">
        <h2>About this run</h2>
        <Fields
          rows={[
            ['Model', <>{run.model.name}<span className="sub">{run.model.digest}</span></>],
            ['Search model', <>{run.embeddingModel.name}<span className="sub">{run.embeddingModel.digest}</span></>],
            ['Prompt', `Version ${run.promptVersion.slice(1)}`],
            ['Recorded', recordedOn(run)],
            ['Time taken', secondsOf(run.durationMs)],
            ['Run ID', run.runId],
            ['Where it ran', <a href={run.workflowRunUrl}>Public GitHub run</a>],
            ['Saved file', <a href={`${SOURCE_URL}/blob/main/data/runs/${run.caseId}.json`}>data/runs/{run.caseId}.json</a>],
          ]}
        />
      </section>
    </Page>
  );
}

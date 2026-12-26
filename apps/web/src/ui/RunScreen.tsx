import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router';
import { casePath, CASES } from '../domain/cases';
import { repairOf, runPath, RUNS, type RecordedRun } from '../domain/runs';
import { SOURCE_URL } from '../product';
import { AnswerHead, Toggle } from './AnswerCard';
import { useBase } from './base';
import { StatusChip, Tile } from './Chip';
import { Citations, type Sourcing } from './Citation';
import { Bot, CircleQuestion, FileText, RouteIcon, ShieldCheck, UserRound, type Icon } from './icons';
import { CASE_STATUS } from './labels';
import { Page } from './Page';
import { PromptComparison } from './PromptComparison';
import { MISSING_LABEL, promptOf, recordedOn, timeOf } from './runs';
import { RunSteps } from './RunSteps';
import { WithSources } from './WithSources';

const JOBS: { who: string; what: string; icon: Icon }[] = [
  { who: 'Python code', icon: RouteIcon, what: 'Reads the records. Decides dates, gaps, current revisions, statuses and permissions.' },
  { who: 'The model', icon: Bot, what: 'Picks the kind of question and words the answer. It cannot change a record or approve anything.' },
  { who: 'The checker', icon: ShieldCheck, what: 'Compares every claim with its records. A failed answer goes back once, and is withheld if it fails again.' },
  { who: 'A person', icon: UserRound, what: 'Confirms the equipment tag, settles conflicts and decides on every follow-up.' },
];

/** Keeps a number such as WO-1048 on one line. */
const unbroken = (text: string) =>
  text.split(/\b([A-Z]{2}-\d+)/).map((part, i) => (i % 2 ? <span key={i} className="runs-id">{part}</span> : part));

function Questions({ shown }: { shown: RecordedRun }) {
  const base = useBase();
  return (
    <nav className="card runs-list" aria-label="Recorded questions">
      <div className="card-head"><h2>Questions</h2></div>
      <ul>
        {RUNS.map((run) => (
          <li key={run.runId}>
            <Link to={`${base}${runPath(run.caseId)}`} aria-current={run === shown ? 'true' : undefined}>
              <b>{unbroken(run.question)}</b>
              <span className="sr-only">. Status: </span>
              <StatusChip status={CASE_STATUS[run.status]} />
              {repairOf(run) && <small>After a rejected draft</small>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const Facts = ({ rows }: { rows: [label: string, value: ReactNode][] }) => (
  <dl className="runs-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
);

function Answer({ run, headingRef, ...sourcing }: Sourcing & { run: RecordedRun; headingRef: Ref<HTMLHeadingElement> }) {
  const guided = CASES.find((c) => c.id === run.caseId);
  const missing = run.missingFields.map((name) => MISSING_LABEL[name] ?? name).join(', ');
  return (
    <section className="card answer" aria-label="Recorded answer">
      <AnswerHead asked={`Recorded answer, ${run.model.name}`} headline={run.question} status={run.status} icon={Bot} headingRef={headingRef} />
      <ul className="runs-claims">
        {run.claims.map((claim) => <li key={claim.text}><p>{claim.text}</p><Citations sources={claim.sources} {...sourcing} /></li>)}
      </ul>
      <div className="runs-asked">
        <Tile tone={run.followUpQuestion || missing ? 'amber' : 'grey'} icon={CircleQuestion} mid />
        <div>
          <b>{run.followUpQuestion ? `It asked: “${run.followUpQuestion}”` : 'It asked nothing'}</b>
          <span>{missing ? `Found missing: ${missing.toLowerCase()}` : 'Found nothing missing'}</span>
        </div>
      </div>
      <Facts
        rows={[
          ['Prompt', promptOf(run)],
          ['Recorded', recordedOn(run)],
          ['Where it ran', <a href={run.workflowRunUrl}>Public GitHub run</a>],
          ...(guided ? [['Answered by fixed rules', <Link to={casePath(guided)}>Guided case in the built-in demo</Link>] as [string, ReactNode]] : []),
        ]}
      />
      <Toggle icon={FileText} label="Exact model and saved file">
        <Facts
          rows={[
            ['Model', <>{run.model.name}<small>{run.model.digest}</small></>],
            ['Search model', <>{run.embeddingModel.name}<small>{run.embeddingModel.digest}</small></>],
            ['Run ID', run.runId],
            ['Saved file', <a href={`${SOURCE_URL}/blob/main/data/runs/${run.caseId}.json`}>data/runs/{run.caseId}.json</a>],
            ['Time taken', timeOf(run.durationMs)],
          ]}
        />
      </Toggle>
    </section>
  );
}

function WhoDecides() {
  return (
    <section className="card">
      <div className="card-head runs-head"><h2>Who decides what</h2></div>
      <ul className="rows">
        {JOBS.map(({ who, what, icon }) => (
          <li key={who}><Tile tone={who === 'A person' ? 'green' : 'grey'} icon={icon} mid /><div className="says"><b>{who}</b><span>{what}</span></div></li>
        ))}
      </ul>
    </section>
  );
}

/** The recorded questions with one of them open. `title` is the name of the browser tab. */
export function RunScreen({ run, title }: { run: RecordedRun; title: string }) {
  const answer = useRef<HTMLHeadingElement>(null);
  const opened = title === run.question;
  useEffect(() => {
    // The page heading takes focus when a page opens. For one run, its answer is the place to start,
    // and on phones it is below the questions.
    if (!opened || document.activeElement?.tagName !== 'H1') return;
    answer.current?.focus({ preventScroll: true });
    if (window.matchMedia('(max-width: 960px)').matches) answer.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [opened]);

  const sources = [...new Set(run.claims.flatMap((c) => c.sources))];
  return (
    <Page
      title={title}
      heading="AI runs"
      sub="Real answers from an AI agent, recorded earlier on GitHub. They are not live, and no model runs here."
    >
      <WithSources sources={sources} initial={sources[0] ?? ''} drawer>
        {(sourcing) => (
          <div className="runs">
            <Questions shown={run} />
            <div className="stack">
              <Answer run={run} headingRef={answer} {...sourcing} />
              <RunSteps run={run} {...sourcing} />
              <WhoDecides />
              <PromptComparison />
            </div>
          </div>
        )}
      </WithSources>
    </Page>
  );
}

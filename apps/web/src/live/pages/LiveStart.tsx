import { Link, Navigate } from 'react-router';
import { Check } from '../../ui/icons';
import { Page } from '../../ui/Page';
import { useLive } from '../live';
import { KeptText, ProblemNote, Waking } from '../Status';

const YOU_GET = [
  'Your own workspace for two hours. Nobody else can see it, and there is no account.',
  'Three people to act as: Alex the coordinator, Jo the supervisor and Sam the auditor. The server decides what each may do.',
  'Dates, statuses and permissions worked out on the server by fixed rules. It runs no AI model.',
  'Fictional records. Approving a follow-up contacts nobody.',
];

export function LiveStart() {
  const { session, ended, wakingSince, startProblem, start } = useLive();
  if (session && !ended) return <Navigate to="/live/overview" replace />;
  return (
    <Page title="Live server" sub="The same records on a real API with a PostgreSQL database.">
      <section className="card pad live-start">
        {wakingSince !== null ? (
          <>
            <Waking />
            <p className="quiet">You can use the <Link to="/overview">built-in demo</Link> while you wait. The menu shows a link when your workspace is ready.</p>
          </>
        ) : (
          <>
            {startProblem && <ProblemNote problem={startProblem} />}
            <button type="button" className="btn primary" onClick={start}>
              {startProblem ? 'Try the live server again' : 'Start a live workspace'}
            </button>
          </>
        )}
        <ul aria-label="What you get">{YOU_GET.map((line) => <li key={line}><Check />{line}</li>)}</ul>
      </section>
      <KeptText />
    </Page>
  );
}

import { Link, Navigate } from 'react-router';
import { Page } from '../../ui/Page';
import { useLive } from '../live';
import { KeptText, ProblemNote, Waking } from '../Status';

export function LiveStart() {
  const { session, ended, wakingSince, startProblem, start } = useLive();
  if (session && !ended) return <Navigate to="/live/orders" replace />;
  return (
    <Page
      title="Live server"
      intro="Work through the same records on a real API with a PostgreSQL database, instead of in your browser."
    >
      <div className="live-start">
        {wakingSince !== null ? (
          <>
            <Waking />
            <p>
              You can go on using the <Link to="/orders">built-in demo</Link> while you wait. A link appears at the top when
              your workspace is ready.
            </p>
          </>
        ) : (
          <>
            {startProblem && <ProblemNote problem={startProblem} />}
            <button type="button" className="btn primary" onClick={start}>
              {startProblem ? 'Try the live server again' : 'Start a live workspace'}
            </button>
          </>
        )}
        <h2>What you get</h2>
        <ul>
          <li>Your own workspace for two hours. Nobody else can see it, and there is no account.</li>
          <li>Three people to act as: Alex the coordinator, Jo the supervisor and Sam the auditor. The server decides what each may do.</li>
          <li>Dates, statuses and permissions worked out on the server by fixed rules. It runs no AI model.</li>
          <li>Fictional records. Approving a follow-up contacts nobody.</li>
        </ul>
      </div>
      <KeptText />
    </Page>
  );
}

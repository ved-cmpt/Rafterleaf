import { useParams } from 'react-router';
import { RUNS } from '../domain/runs';
import { RunScreen } from '../ui/RunScreen';
import { NotFound } from './NotFound';

export function Run() {
  const { id } = useParams();
  const run = RUNS.find((r) => r.caseId === id);
  return run ? <RunScreen key={run.runId} run={run} title={run.question} /> : <NotFound />;
}

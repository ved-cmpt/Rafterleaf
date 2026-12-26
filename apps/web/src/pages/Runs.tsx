import { RUNS } from '../domain/runs';
import { RunScreen } from '../ui/RunScreen';
import { NotFound } from './NotFound';

/** The question list with the first run open. */
export function Runs() {
  const [first] = RUNS;
  return first ? <RunScreen run={first} title="AI runs" /> : <NotFound />;
}
